"use client"

import React, { useState, useEffect } from 'react';
import DeckGL from '@deck.gl/react';
import { SolidPolygonLayer } from '@deck.gl/layers';
import { Map } from '@vis.gl/react-mapbox';

import { useCrimeBuckets } from '../hooks/useCrimeBuckets';
import { DataBucketPanel } from './DataBucketPanel';
import { createCrimeScatterLayer } from './CrimeScatterLayer';
import { createCrime2DStackLayer } from './Crime2DStackLayer';
import { createCrime3DStackLayer } from './Crime3DStackLayer';
import { generateStackedCrimeData } from '../utils/crimeClusterUtils';
import { getNextBucketColor } from '../types/dataBucket';

// 범죄 카테고리 정보
const crimeCategories = [
  { code: 'VIO', name: '폭력범죄', color: [220, 53, 69] },   // Red
  { code: 'SEX', name: '성범죄',  color: [176, 0, 96] },     // Magenta
  { code: 'ROB', name: '강도',    color: [255, 128, 0] },    // Orange
  { code: 'BUR', name: '침입절도', color: [255, 191, 0] },   // Amber
  { code: 'THF', name: '절도',    color: [240, 221, 0] },    // Yellow
  { code: 'VEH', name: '차량범죄', color: [0, 123, 255] },   // Vivid Blue
  { code: 'WPN', name: '무기관련', color: [255, 0, 102] },   // Hot-Pink
  { code: 'DRG', name: '마약관련', color: [131, 56, 236] },  // Violet
  { code: 'FRD', name: '사기범죄', color: [0, 169, 157] },   // Teal
  { code: 'DUI', name: '음주운전', color: [0, 128, 0] },     // Green
  { code: 'VAN', name: '반달리즘', color: [139, 69, 19] },   // Saddle Brown
  { code: 'PUB', name: '공공질서', color: [102, 178, 255] }, // Light Blue
  { code: 'OTH', name: '기타',    color: [140, 140, 140] }   // Mid-Grey
];

// 호환성을 위한 색상 맵
const categoryColors = crimeCategories.reduce((acc, cat) => {
  acc[cat.code] = cat.color;
  return acc;
}, {} as Record<string, number[]>);

const RiskReplayMap = () => {
  const [viewState, setViewState] = useState({
    longitude: -122.3321,
    latitude: 47.6062,
    zoom: 11,
    pitch: 0,
    bearing: 0
  });

  const [selectedCity, setSelectedCity] = useState('seattle');
  const [selectedCrime, setSelectedCrime] = useState<any>(null);
  const [searchRadius, setSearchRadius] = useState(0.7); // km (기본값 0.7km)
  const [showAllTime, setShowAllTime] = useState(true);
  const [selectedHour, setSelectedHour] = useState(12); // 0-23
  const [selectedMinute, setSelectedMinute] = useState(0); // 0-59 (부드러운 재생용)
  const [timeRangeMinutes, setTimeRangeMinutes] = useState(60); // 10분-180분(3시간)
  const [isPlaying, setIsPlaying] = useState(false);
  const [selectedCategories, setSelectedCategories] = useState<Set<string>>(
    new Set(crimeCategories.map(cat => cat.code)) // 초기값: 모든 카테고리 선택
  );
  const [viewMode, setViewMode] = useState<'flat' | '2d-stack' | '3d-stack'>('flat');
  const [radiusPreview, setRadiusPreview] = useState<{bucketId: string, radius: number} | null>(null);
  const [showBoundingBoxes, setShowBoundingBoxes] = useState(false); // bounding box 표시 여부
  const [isControlExpanded, setIsControlExpanded] = useState(false); // 컨트롤 패널 확장 상태

  // 스택 모드일 때 카메라 각도 자동 조정
  React.useEffect(() => {
    if (viewMode === '2d-stack' || viewMode === '3d-stack') {
      setViewState(prev => ({ ...prev, pitch: 45 }));
    } else {
      setViewState(prev => ({ ...prev, pitch: 0 }));
    }
  }, [viewMode]);

  // 시각화 모드 순환 함수
  const cycleViewMode = () => {
    const modes: ('flat' | '2d-stack' | '3d-stack')[] = ['flat', '2d-stack', '3d-stack'];
    const currentIndex = modes.indexOf(viewMode);
    const nextIndex = (currentIndex + 1) % modes.length;
    setViewMode(modes[nextIndex]);
  };

  // 현재 시각화 모드 정보
  const getViewModeInfo = () => {
    switch (viewMode) {
      case 'flat': return { icon: '⚪', label: '평면' };
      case '2d-stack': return { icon: '📊', label: '2D' };
      case '3d-stack': return { icon: '🌐', label: '3D' };
    }
  };


  // 데이터 버킷 관리 훅
  const {
    buckets,
    activeBucketId,
    setActiveBucketId,
    canCreateBucket,
    createBucket,
    deleteBucket,
    pauseBucketLoading,
    resumeBucketLoading,
    renameBucket,
    retryWithSmallerRadius,
    getAllCrimesFromBuckets
  } = useCrimeBuckets();

  const allCrimes = getAllCrimesFromBuckets(showBoundingBoxes); // showBoundingBoxes에 따라 다른 데이터
  
  // 다음에 할당될 색상 계산
  const nextColor = getNextBucketColor(buckets.map(b => b.color));

  // HEX 색상을 RGB 배열로 변환
  const hexToRgb = (hex: string): [number, number, number] => {
    const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
    return result ? [
      parseInt(result[1], 16),
      parseInt(result[2], 16),
      parseInt(result[3], 16)
    ] : [128, 128, 128];
  };

  // 다음 색상의 RGB 값
  const nextColorRgb = hexToRgb(nextColor);

  // 숫자 축약 표시 함수
  const formatCount = (count: number): string => {
    if (count >= 1000000) {
      return `${(count / 1000000).toFixed(1)}M`;
    } else if (count >= 1000) {
      return `${(count / 1000).toFixed(1)}K`;
    }
    return count.toString();
  };
  
  // 디버깅
  React.useEffect(() => {
    console.log('🔍 Buckets:', buckets.length);
    buckets.forEach(bucket => {
      console.log(`  - ${bucket.name}: ${bucket.status}, ${bucket.data.length} crimes`);
    });
    console.log('📊 All crimes from buckets:', allCrimes.length);
  }, [buckets, allCrimes]);

  // 시간 및 카테고리 필터링된 범죄 데이터 (지도 표시용 - 모든 데이터)
  const filteredCrimes = React.useMemo(() => {
    let filtered = allCrimes;
    
    // 카테고리 필터링 (선택 상태 정확히 반영)
    filtered = filtered.filter(crime => selectedCategories.has(crime.risk_category));
    
    // 시간 필터링
    if (!showAllTime) {
      filtered = filtered.filter(crime => {
        const crimeDate = new Date(crime.offense_datetime);
        const crimeHour = crimeDate.getHours();
        const crimeMinutes = crimeDate.getMinutes();
        
        // 선택된 시간을 분으로 변환 (selectedMinute 포함)
        const selectedTotalMinutes = selectedHour * 60 + selectedMinute;
        const crimeTotalMinutes = crimeHour * 60 + crimeMinutes;
        
        // 시간 범위 계산 (앞뒤로 timeRangeMinutes/2)
        const halfRange = timeRangeMinutes / 2;
        const startMinutes = selectedTotalMinutes - halfRange;
        const endMinutes = selectedTotalMinutes + halfRange;
        
        // 24시간 경계 처리
        if (startMinutes < 0) {
          // 전날로 넘어가는 경우
          return crimeTotalMinutes >= (1440 + startMinutes) || crimeTotalMinutes <= endMinutes;
        } else if (endMinutes >= 1440) {
          // 다음날로 넘어가는 경우
          return crimeTotalMinutes >= startMinutes || crimeTotalMinutes <= (endMinutes - 1440);
        } else {
          return crimeTotalMinutes >= startMinutes && crimeTotalMinutes <= endMinutes;
        }
      });
    }
    
    return filtered;
  }, [allCrimes, selectedCategories, showAllTime, selectedHour, selectedMinute, timeRangeMinutes]);


  // 검색 버튼 핸들러
  const handleSearchThisArea = async () => {
    const center = {
      latitude: viewState.latitude,
      longitude: viewState.longitude
    };
    
    const validation = canCreateBucket(center, searchRadius);
    if (!validation.canCreate) {
      alert(validation.reason);
      return;
    }
    
    try {
      const isCurrentlyLoading = buckets.some(b => b.status === 'loading');
      await createBucket(selectedCity, center, searchRadius);
      
      // 큐에 추가되었다는 피드백
      if (isCurrentlyLoading) {
        // 간단한 알림 (나중에 토스트로 교체 가능)
        console.log('새 영역이 대기열에 추가되었습니다.');
      }
    } catch (error) {
      alert(error instanceof Error ? error.message : '영역 생성 실패');
    }
  };


  // 시간대별 레이블과 이모지
  const getTimeLabel = (hour: number) => {
    if (hour >= 5 && hour < 9) return { label: 'Morning', emoji: '🌅' };
    if (hour >= 9 && hour < 12) return { label: 'Late Morning', emoji: '☀️' };
    if (hour >= 12 && hour < 17) return { label: 'Afternoon', emoji: '🌞' };
    if (hour >= 17 && hour < 20) return { label: 'Evening', emoji: '🌆' };
    if (hour >= 20 && hour < 24) return { label: 'Night', emoji: '🌙' };
    return { label: 'Dawn', emoji: '🌌' };
  };

  // 자동 재생 효과 (30fps로 24시간을 24초에)
  useEffect(() => {
    if (!isPlaying || showAllTime) return;

    const fps = 30;
    const totalFrames = fps * 24; // 24초 * 30fps = 720 프레임
    const minutesPerFrame = (24 * 60) / totalFrames; // 총 1440분 / 720프레임 = 2분/프레임

    const interval = setInterval(() => {
      setSelectedMinute(prev => {
        const nextMinute = prev + minutesPerFrame;
        const totalMinutes = selectedHour * 60 + nextMinute;
        
        if (totalMinutes >= 24 * 60) {
          setIsPlaying(false); // 24시간 완료 시 정지
          setSelectedHour(0);
          return 0;
        }
        
        const newHour = Math.floor(totalMinutes / 60);
        const newMinute = totalMinutes % 60;
        
        if (newHour !== selectedHour) {
          setSelectedHour(newHour);
        }
        
        return newMinute;
      });
    }, 1000 / fps); // 30fps = 33.33ms

    return () => clearInterval(interval);
  }, [isPlaying, showAllTime, selectedHour]);

  // 재생 시작/정지 핸들러
  const togglePlayback = () => {
    if (!isPlaying) {
      setShowAllTime(false); // 전체 시간 표시 해제
      if (selectedHour >= 23 && selectedMinute > 30) {
        setSelectedHour(0); // 23시 30분 이후면 0시부터 재시작
        setSelectedMinute(0);
      }
    }
    setIsPlaying(!isPlaying);
  };

  // 반경 미리보기 핸들러
  const handleRadiusPreview = (bucketId: string, newRadius: number | null) => {
    if (newRadius === null) {
      setRadiusPreview(null);
    } else {
      setRadiusPreview({ bucketId, radius: newRadius });
    }
  };

  // 카테고리 필터 핸들러
  const toggleCategory = (categoryCode: string) => {
    setSelectedCategories(prev => {
      const newSet = new Set(prev);
      if (newSet.has(categoryCode)) {
        newSet.delete(categoryCode);
      } else {
        newSet.add(categoryCode);
      }
      return newSet;
    });
  };

  const toggleAllCategories = () => {
    if (selectedCategories.size === crimeCategories.length) {
      // 모든 카테고리가 선택되어 있으면 모두 해제
      setSelectedCategories(new Set());
    } else {
      // 일부만 선택되어 있으면 모두 선택
      setSelectedCategories(new Set(crimeCategories.map(cat => cat.code)));
    }
  };

  // 선택된 도시에 따라 뷰포트 변경
  const cityViewports = {
    seattle: {
      longitude: -122.3321,
      latitude: 47.6062,
      zoom: 11
    },
    nyc: {
      longitude: -74.0060,
      latitude: 40.7128,
      zoom: 11
    }
  };

  const handleCityChange = (city: string) => {
    setSelectedCity(city);
    setViewState({
      ...viewState,
      ...cityViewports[city as keyof typeof cityViewports]
    });
  };

  // 줌 레벨에 따른 반경 계산
  const getRadiusScale = () => {
    const zoom = viewState.zoom;
    if (zoom < 10) return 50;
    if (zoom < 12) return 40;
    if (zoom < 14) return 30;
    if (zoom < 16) return 20;
    return 15;
  };

  // 스택 데이터 생성 (메모이제이션)
  const stackedCrimeData = React.useMemo(() => {
    if (viewMode === 'flat') return [];
    console.log('🔍 Generating stacked data for', filteredCrimes.length, 'crimes');
    
    // 샘플 범죄 데이터 로깅
    if (filteredCrimes.length > 0) {
      console.log('📍 Sample crime data:');
      filteredCrimes.slice(0, 5).forEach((crime, i) => {
        console.log(`  ${i}: id=${crime.id}, lat=${crime.latitude.toFixed(6)}, lng=${crime.longitude.toFixed(6)}`);
      });
      
      // ID 중복 검사
      const ids = filteredCrimes.map(c => c.id);
      const uniqueIds = new Set(ids);
      console.log(`🆔 ID Stats: ${ids.length} total, ${uniqueIds.size} unique, ${ids.filter(id => id === null).length} null`);
    }
    
    const result = generateStackedCrimeData(filteredCrimes, 25, 30); // 25m 클러스터링, 30m 스택 높이
    console.log('✅ Generated', result.length, 'stacked positions');
    
    // 스택 결과 샘플 로깅
    if (result.length > 0) {
      console.log('📚 Sample stacked positions:');
      result.slice(0, 5).forEach((crime, i) => {
        const sp = crime.stackPosition;
        console.log(`  ${i}: lat=${sp?.latitude?.toFixed(6)}, lng=${sp?.longitude?.toFixed(6)}, elev=${sp?.elevation?.toFixed(1)}`);
      });
    }
    
    return result;
  }, [filteredCrimes, viewMode]);

  // 범죄 데이터 레이어 생성
  const crimeLayer = React.useMemo(() => {
    console.log('Filtered crimes count:', filteredCrimes.length);
    console.log('View mode:', viewMode);
    
    const layerProps = {
      data: viewMode === 'flat' ? filteredCrimes : stackedCrimeData,
      categoryColors,
      getRadiusScale,
      onHover: (info: any) => {
        if (info.object) {
          console.log('Crime hovered:', info.object);
        }
      },
      onClick: (info: any) => {
        if (info.object) {
          setSelectedCrime(info.object);
        }
      }
    };

    switch(viewMode) {
      case 'flat':
        return createCrimeScatterLayer(layerProps);
      case '2d-stack':
        return createCrime2DStackLayer(layerProps);
      case '3d-stack':
        return createCrime3DStackLayer(layerProps);
      default:
        return createCrimeScatterLayer(layerProps);
    }
  }, [viewMode, stackedCrimeData, filteredCrimes, categoryColors, getRadiusScale]);

  // 반경 원 생성 함수
  const generateCircle = (center: [number, number], radiusKm: number, points = 64) => {
    const coords = [];
    for (let i = 0; i <= points; i++) {
      const angle = (i / points) * 2 * Math.PI;
      // 1도 = 약 111km
      const lat = center[1] + (radiusKm / 111) * Math.cos(angle);
      const lng = center[0] + (radiusKm / (111 * Math.cos(center[1] * Math.PI / 180))) * Math.sin(angle);
      coords.push([lng, lat]);
    }
    return [coords];
  };

  // 반경 원 레이어
  const radiusLayer = new SolidPolygonLayer({
    id: 'search-radius',
    data: [
      {
        polygon: generateCircle([viewState.longitude, viewState.latitude], searchRadius)
      }
    ],
    getPolygon: d => d.polygon,
    getFillColor: [...nextColorRgb, 50], // 다음 할당될 색상과 맞춤
    getLineColor: [...nextColorRgb, 200], // 다음 할당될 색상과 맞춤
    getLineWidth: 2,
    lineWidthMinPixels: 2,
    pickable: false,
    filled: true,
    stroked: true
  });

  // 반경 미리보기 레이어
  const radiusPreviewLayer = radiusPreview ? new SolidPolygonLayer({
    id: 'radius-preview',
    data: [
      {
        polygon: (() => {
          const bucket = buckets.find(b => b.id === radiusPreview.bucketId);
          if (!bucket) return [];
          return generateCircle([bucket.center.longitude, bucket.center.latitude], radiusPreview.radius);
        })()
      }
    ],
    getPolygon: d => d.polygon,
    getFillColor: [34, 197, 94, 80], // 녹색 반투명
    getLineColor: [34, 197, 94, 200], // 녹색
    getLineWidth: 3,
    lineWidthMinPixels: 3,
    pickable: false,
    filled: true,
    stroked: true
  }) : null;

  // bounding box 생성 함수
  const generateBoundingBox = (bounds: { minLat: number; maxLat: number; minLng: number; maxLng: number }) => {
    return [[
      [bounds.minLng, bounds.minLat],
      [bounds.maxLng, bounds.minLat],
      [bounds.maxLng, bounds.maxLat],
      [bounds.minLng, bounds.maxLat],
      [bounds.minLng, bounds.minLat]
    ]];
  };


  // 새 영역의 bounding box 미리보기 레이어
  const newAreaBoundingBoxLayer = showBoundingBoxes ? new SolidPolygonLayer({
    id: 'new-area-bounding-box',
    data: [{
      polygon: (() => {
        // 현재 뷰포트 중심에서 검색 반경의 bounding box 계산
        const latDelta = searchRadius / 111;
        const lngDelta = searchRadius / (111 * Math.cos(viewState.latitude * Math.PI / 180));
        
        const bounds = {
          minLat: viewState.latitude - latDelta,
          maxLat: viewState.latitude + latDelta,
          minLng: viewState.longitude - lngDelta,
          maxLng: viewState.longitude + lngDelta
        };
        
        return generateBoundingBox(bounds);
      })()
    }],
    getPolygon: d => d.polygon,
    getFillColor: [...nextColorRgb, 30], // 다음 할당될 색상과 맞춤
    getLineColor: [...nextColorRgb, 150], // 다음 할당될 색상과 맞춤
    getLineWidth: 2,
    lineWidthMinPixels: 2,
    pickable: false,
    filled: true,
    stroked: true,
    lineDashArray: [10, 5] // 긴 점선
  }) : null;

  // 날짜 포맷 함수
  const formatDateTime = (datetime: string) => {
    const date = new Date(datetime);
    return date.toLocaleString('ko-KR', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  // 기존 영역들의 bounding box 레이어들
  const boundingBoxLayers = buckets.map(bucket => 
    new SolidPolygonLayer({
      id: `bounding-box-${bucket.id}`,
      data: [{
        polygon: generateBoundingBox(bucket.bounds)
      }],
      getPolygon: d => d.polygon,
      getFillColor: [
        ...hexToRgb(bucket.color),
        20 // 매우 연한 투명도
      ],
      getLineColor: [
        ...hexToRgb(bucket.color),
        80 // 연한 경계선
      ],
      getLineWidth: 1,
      lineWidthMinPixels: 1,
      pickable: false,
      filled: true,
      stroked: true,
      lineDashArray: [5, 5] // 점선
    })
  );

  return (
    <div className="w-full h-screen relative overflow-hidden">
      {/* 도시 선택 - 우측 상단 */}
      <div className="absolute top-4 right-4 z-20">
        <select 
          value={selectedCity}
          onChange={(e) => handleCityChange(e.target.value)}
          className="bg-white dark:bg-gray-800 text-gray-900 dark:text-white border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 text-sm font-medium shadow-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          <option value="seattle">🏙️ 시애틀</option>
          <option value="nyc">🗽 뉴욕</option>
        </select>
      </div>

      {/* 영역 추가 컨트롤 바 - 중앙 상단 (세로 스택) */}
      <div className="absolute top-4 left-1/2 transform -translate-x-1/2 z-20">
        <div className="bg-white/95 dark:bg-gray-800/95 backdrop-blur-sm rounded-2xl shadow-xl border border-gray-200/50 dark:border-gray-600/50 transition-all duration-300 hover:shadow-2xl overflow-hidden">
          <div className="p-4 flex flex-col space-y-3">
            {/* 새 영역 추가 버튼 (반경 정보 통합) */}
            <button
              onClick={handleSearchThisArea}
              className="relative overflow-hidden font-medium py-3 px-4 rounded-xl flex items-center justify-center gap-2 transition-all duration-200 shadow-sm text-white"
              style={{
                background: `linear-gradient(135deg, ${nextColor}, ${nextColor}dd)`,
                boxShadow: `0 4px 12px ${nextColor}33`
              }}
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
              </svg>
              <span className="text-sm font-medium">
                새 영역 추가
              </span>
              <span className="text-xs bg-white/20 px-2 py-0.5 rounded-full">
                {searchRadius}km
              </span>
            </button>
            
            {/* 검색 반경 슬라이더 */}
            <div className="space-y-2">
              <div className="relative">
                <input
                  type="range"
                  min="0.4"
                  max="1"
                  step="0.1"
                  value={searchRadius}
                  onChange={(e) => {
                    setSearchRadius(Number(e.target.value));
                  }}
                  className="w-full h-2 bg-gray-200 dark:bg-gray-600 rounded-lg appearance-none cursor-pointer slider-thumb"
                  style={{
                    background: `linear-gradient(to right, 
                      #3b82f6 0%, 
                      #3b82f6 ${((searchRadius - 0.4) / (1 - 0.4)) * 100}%, 
                      #e5e7eb ${((searchRadius - 0.4) / (1 - 0.4)) * 100}%, 
                      #e5e7eb 100%)`
                  }}
                />
                <div className="flex justify-between text-xs text-gray-400 mt-1">
                  <span>0.4km</span>
                  <span>1.0km</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 범죄 상세정보 팝업 */}
      {selectedCrime && (
        <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 z-30 bg-white dark:bg-gray-800 rounded-lg shadow-2xl p-6 max-w-md w-full mx-4">
          <div className="flex justify-between items-start mb-4">
            <h2 className="text-xl font-bold text-gray-900 dark:text-white">범죄 상세정보</h2>
            <button
              onClick={() => setSelectedCrime(null)}
              className="text-gray-400 hover:text-gray-600 dark:text-gray-300 dark:hover:text-gray-100"
            >
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
          
          <div className="space-y-3">
            <div className="flex items-center space-x-2">
              <div 
                className="w-4 h-4 rounded-full"
                style={{backgroundColor: `rgb(${(categoryColors[selectedCrime.risk_category as keyof typeof categoryColors] || [128, 128, 128]).join(',')})`}}
              />
              <span className="font-medium text-gray-900 dark:text-white">{selectedCrime.risk_category}</span>
            </div>
            
            <div className="space-y-3">
              {/* 범죄 카테고리 정보 */}
              <div>
                <span className="text-gray-500 dark:text-gray-400 text-sm">범죄 유형</span>
                <p className="font-medium text-gray-900 dark:text-white">{selectedCrime.offense_category}</p>
                {selectedCrime.offense_subcategory && (
                  <p className="text-sm text-gray-600 dark:text-gray-300">세부 유형: {selectedCrime.offense_subcategory}</p>
                )}
              </div>
              
              {/* 기타 정보 그리드 */}
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <span className="text-gray-500 dark:text-gray-400">위험도</span>
                  <p className="font-medium text-red-600 dark:text-red-400">{selectedCrime.risk_score.toFixed(2)}</p>
                </div>
                <div>
                  <span className="text-gray-500 dark:text-gray-400">도시</span>
                  <p className="font-medium text-gray-900 dark:text-white capitalize">{selectedCrime.city}</p>
                </div>
                <div className="col-span-2">
                  <span className="text-gray-500 dark:text-gray-400">발생 일시</span>
                  <p className="font-medium text-gray-900 dark:text-white">{formatDateTime(selectedCrime.offense_datetime)}</p>
                </div>
              </div>
            </div>
            
            <div>
              <span className="text-gray-500 dark:text-gray-400 text-sm">위치</span>
              <p className="font-medium text-gray-900 dark:text-white">{selectedCrime.block_address || '주소 정보 없음'}</p>
              {selectedCrime.neighborhood && (
                <p className="text-sm text-gray-600 dark:text-gray-300">지역: {selectedCrime.neighborhood}</p>
              )}
              {selectedCrime.borough && (
                <p className="text-sm text-gray-600 dark:text-gray-300">자치구: {selectedCrime.borough}</p>
              )}
              <p className="text-xs text-gray-400 dark:text-gray-500 mt-1">
                좌표: {selectedCrime.latitude.toFixed(6)}, {selectedCrime.longitude.toFixed(6)}
              </p>
            </div>
            
            <div className="pt-3 border-t border-gray-200 dark:border-gray-600">
              <p className="text-xs text-gray-500 dark:text-gray-400">
                ID: {selectedCrime.id}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* 컨트롤 패널 - 최소화 가능 */}
      {buckets.length > 0 && (
        <div className="absolute top-4 left-4 z-10">
          <div className="w-60 bg-white/95 dark:bg-gray-800/95 backdrop-blur-sm rounded-2xl shadow-xl border border-gray-200/50 dark:border-gray-600/50 transition-all duration-300 hover:shadow-2xl overflow-hidden">
            
            {/* 헤더 - 항상 표시 */}
            <div className={`flex items-center justify-between p-4 ${isControlExpanded ? 'pb-2' : ''}`}>
              <div className="flex items-center gap-3">
                <h1 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2">
                  <span className="text-xl">🎛️</span>
                  컨트롤
                </h1>
                
                {/* 시각화 모드 순환 버튼 - 최소화 상태에서만 표시 */}
                {!isControlExpanded && (
                  <button
                    onClick={cycleViewMode}
                    className="flex items-center justify-center w-8 h-8 bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 rounded-lg transition-colors"
                    title={`현재: ${getViewModeInfo().label} (클릭하여 변경)`}
                  >
                    <span className="text-sm">{getViewModeInfo().icon}</span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                {/* 데이터 건수 */}
                <div className="text-xs text-gray-500 dark:text-gray-400 bg-blue-50 dark:bg-blue-900/20 px-2 py-1 rounded-full">
                  {formatCount(filteredCrimes.length)}
                </div>
                
                {/* 접기/펼치기 버튼 */}
                <button
                  onClick={() => setIsControlExpanded(!isControlExpanded)}
                  className="p-1.5 text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors"
                  title={isControlExpanded ? "접기" : "펼치기"}
                >
                  <svg className={`w-4 h-4 transition-transform duration-200 ${isControlExpanded ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                  </svg>
                </button>
              </div>
            </div>

            {/* 확장 컨텐츠 */}
            <div className={`transition-all duration-300 overflow-hidden ${isControlExpanded ? 'max-h-[32rem] opacity-100' : 'max-h-0 opacity-0'}`}>
              <div className="px-4 pb-4 space-y-4">
                {/* 시각화 모드 세그먼트 컨트롤 - 확장 상태에서만 표시 */}
                <div>
                  <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300 flex items-center gap-2 mb-3">
                    <span>🎨</span> 시각화 모드
                  </h3>
                  <div className="flex bg-gray-100 dark:bg-gray-700 rounded-xl p-1">
                    {[
                      { mode: 'flat' as const, icon: '⚪', label: '평면' },
                      { mode: '2d-stack' as const, icon: '📊', label: '2D' },
                      { mode: '3d-stack' as const, icon: '🌐', label: '3D' }
                    ].map((item) => (
                      <button
                        key={item.mode}
                        onClick={() => setViewMode(item.mode)}
                        className={`
                          flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-medium transition-all duration-200
                          ${viewMode === item.mode
                            ? 'bg-white dark:bg-gray-600 text-gray-900 dark:text-white shadow-sm'
                            : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200'
                          }
                        `}
                      >
                        <span className="text-sm">{item.icon}</span>
                        <span>{item.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* 영역 표시 토글 */}
                <div>
                  <label className="flex items-center justify-between cursor-pointer bg-gray-50 dark:bg-gray-700/50 rounded-xl p-3 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors">
                    <div className="flex items-start gap-2">
                      <span className="text-sm mt-0.5">🔲</span>
                      <div className="flex-1">
                        <div className="text-sm font-medium text-gray-900 dark:text-white leading-tight">영역 경계 표시</div>
                        <div className="text-xs text-gray-500 dark:text-gray-400 leading-tight mt-0.5">
                          {showBoundingBoxes ? '사각형 + 전체 데이터' : '원형 + 반경 내 데이터'}
                        </div>
                      </div>
                    </div>
                    <div className="relative flex-shrink-0 ml-3">
                      <input
                        type="checkbox"
                        checked={showBoundingBoxes}
                        onChange={(e) => setShowBoundingBoxes(e.target.checked)}
                        className="sr-only"
                      />
                      <div className={`
                        w-10 h-6 rounded-full transition-colors duration-200 ease-in-out flex items-center
                        ${showBoundingBoxes ? 'bg-blue-500' : 'bg-gray-300 dark:bg-gray-600'}
                      `}>
                        <div className={`
                          w-4 h-4 bg-white rounded-full shadow-sm transition-transform duration-200 ease-in-out
                          ${showBoundingBoxes ? 'translate-x-5' : 'translate-x-1'}
                        `} />
                      </div>
                    </div>
                  </label>
                </div>

                {/* 범죄 유형 필터 */}
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300 flex items-center gap-2">
                      <span>🏷️</span> 범죄 유형
                    </h3>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-gray-500 dark:text-gray-400 bg-gray-100 dark:bg-gray-700 px-2 py-1 rounded-full">
                        {selectedCategories.size}/{crimeCategories.length}
                      </span>
                      <button
                        onClick={toggleAllCategories}
                        className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 px-2 py-1 rounded-md hover:bg-blue-50 dark:hover:bg-blue-900/20 transition-colors"
                      >
                        {selectedCategories.size === crimeCategories.length ? '해제' : '전체'}
                      </button>
                    </div>
                  </div>
                  
                  <div className="grid grid-cols-1 gap-2 max-h-64 overflow-y-auto">
                    {crimeCategories.map(category => (
                      <label
                        key={category.code}
                        className="group flex items-center cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-700/50 p-2 rounded-lg transition-colors"
                      >
                        <div className="relative">
                          <input
                            type="checkbox"
                            checked={selectedCategories.has(category.code)}
                            onChange={() => toggleCategory(category.code)}
                            className="sr-only"
                          />
                          <div className={`
                            w-4 h-4 rounded border-2 transition-all duration-200 flex items-center justify-center
                            ${selectedCategories.has(category.code)
                              ? 'bg-blue-500 border-blue-500' 
                              : 'border-gray-300 dark:border-gray-600 group-hover:border-gray-400 dark:group-hover:border-gray-500'
                            }
                          `}>
                            {selectedCategories.has(category.code) && (
                              <svg className="w-3 h-3 text-white" fill="currentColor" viewBox="0 0 20 20">
                                <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                              </svg>
                            )}
                          </div>
                        </div>
                        <div 
                          className="w-3 h-3 rounded-full ml-2 mr-2 flex-shrink-0" 
                          style={{backgroundColor: `rgb(${category.color.join(',')})`}}
                        />
                        <span className="text-xs text-gray-700 dark:text-gray-300 truncate font-medium">{category.name}</span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 데이터 버킷 패널 */}
      <DataBucketPanel
        buckets={buckets}
        activeBucketId={activeBucketId}
        onBucketClick={(bucketId) => {
          setActiveBucketId(bucketId);
          const bucket = buckets.find(b => b.id === bucketId);
          if (bucket) {
            setViewState(prev => ({
              ...prev,
              longitude: bucket.center.longitude,
              latitude: bucket.center.latitude
            }));
          }
        }}
        onBucketDelete={deleteBucket}
        onBucketPause={pauseBucketLoading}
        onBucketResume={resumeBucketLoading}
        onBucketRename={renameBucket}
        onBucketRetrySmaller={retryWithSmallerRadius}
        onRadiusPreview={handleRadiusPreview}
      />

      {/* 지도 */}
      <div className="absolute inset-0 overflow-hidden">
        <DeckGL
          viewState={viewState}
          onViewStateChange={(evt) => setViewState(evt.viewState as typeof viewState)}
          controller={true}
          layers={[
            ...buckets.map(bucket => (
              new SolidPolygonLayer({
                id: `bucket-area-${bucket.id}`,
                data: [{
                  polygon: generateCircle(
                    [bucket.center.longitude, bucket.center.latitude], 
                    bucket.radiusKm
                  )
                }],
                getPolygon: d => d.polygon,
                getFillColor: [
                  ...hexToRgb(bucket.color),
                  bucket.id === activeBucketId ? 50 : 20
                ],
                getLineColor: [
                  ...hexToRgb(bucket.color),
                  bucket.id === activeBucketId ? 200 : 100
                ],
                getLineWidth: bucket.id === activeBucketId ? 3 : 2,
                lineWidthMinPixels: 2,
                pickable: true,
                onClick: () => {
                  setActiveBucketId(bucket.id);
                  setViewState(prev => ({
                    ...prev,
                    longitude: bucket.center.longitude,
                    latitude: bucket.center.latitude
                  }));
                },
                filled: true,
                stroked: true
              })
            )),
            ...(showBoundingBoxes ? boundingBoxLayers : []),
            radiusLayer,
            ...(newAreaBoundingBoxLayer ? [newAreaBoundingBoxLayer] : []),
            ...(radiusPreviewLayer ? [radiusPreviewLayer] : []),
            crimeLayer
          ]}
          style={{ width: '100%', height: '100%' }}
        >
          <Map
            mapboxAccessToken={process.env.NEXT_PUBLIC_MAPBOX_TOKEN}
            mapStyle="mapbox://styles/mapbox/dark-v10"
            style={{ width: '100%', height: '100%' }}
          />
        </DeckGL>
      </div>

      {/* 타임랩스 플레이어 - 미니멀 디자인 */}
      {buckets.length > 0 && (
        <div className="absolute bottom-4 right-4 z-10">
          <div className="group">
            {/* 전체 시간 토글 */}
            <div className="mb-2 flex justify-end">
              <label className="flex items-center gap-2 bg-white/90 dark:bg-gray-800/90 backdrop-blur-sm rounded-full px-3 py-1.5 shadow-sm">
                <span className="text-xs font-medium text-gray-700 dark:text-gray-300">전체 시간</span>
                <input
                  type="checkbox"
                  checked={showAllTime}
                  onChange={(e) => setShowAllTime(e.target.checked)}
                  className="w-4 h-4 rounded"
                />
              </label>
            </div>

            {!showAllTime && (
              <div className="bg-white/95 dark:bg-gray-800/95 backdrop-blur-sm rounded-2xl shadow-xl border border-gray-200/50 dark:border-gray-600/50 transition-all duration-300 group-hover:shadow-2xl">
                {/* 컴팩트 플레이어 바 */}
                <div className="flex items-center gap-3 px-4 py-3">
                  {/* 재생 버튼 */}
                  <button
                    onClick={togglePlayback}
                    className={`
                      flex items-center justify-center w-10 h-10 rounded-full transition-all duration-200 shadow-sm
                      ${isPlaying 
                        ? 'bg-red-500 hover:bg-red-600 text-white shadow-red-200 dark:shadow-red-900/50' 
                        : 'bg-blue-500 hover:bg-blue-600 text-white shadow-blue-200 dark:shadow-blue-900/50'
                      }
                    `}
                  >
                    {isPlaying ? (
                      <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
                        <path d="M6 4h4v16H6V4zm8 0h4v16h-4V4z" />
                      </svg>
                    ) : (
                      <svg className="w-5 h-5 ml-0.5" fill="currentColor" viewBox="0 0 24 24">
                        <path d="M8 5v14l11-7z" />
                      </svg>
                    )}
                  </button>

                  {/* 현재 시간 표시 */}
                  <div className="flex items-center gap-2">
                    <span className="text-2xl">{getTimeLabel(selectedHour).emoji}</span>
                    <div className="flex flex-col">
                      <span className="text-sm font-bold text-gray-900 dark:text-white leading-none">
                        {String(selectedHour).padStart(2, '0')}:{String(Math.floor(selectedMinute)).padStart(2, '0')}
                      </span>
                      <span className="text-xs text-gray-500 dark:text-gray-400 leading-none">
                        {getTimeLabel(selectedHour).label}
                      </span>
                    </div>
                  </div>

                  {/* 시간 슬라이더 */}
                  <div className="flex-1 px-2">
                    <div className="relative">
                      <input
                        type="range"
                        min="0"
                        max="23"
                        value={selectedHour}
                        onChange={(e) => {
                          if (!isPlaying) {
                            setSelectedHour(Number(e.target.value));
                            setSelectedMinute(0);
                          }
                        }}
                        disabled={isPlaying}
                        className={`
                          w-full h-2 bg-gray-200 dark:bg-gray-600 rounded-lg appearance-none cursor-pointer
                          disabled:opacity-50 disabled:cursor-not-allowed
                          slider-thumb
                        `}
                        style={{
                          background: `linear-gradient(to right, 
                            #3b82f6 0%, 
                            #3b82f6 ${(selectedHour / 23) * 100}%, 
                            #e5e7eb ${(selectedHour / 23) * 100}%, 
                            #e5e7eb 100%)`
                        }}
                      />
                      <div className="flex justify-between text-xs text-gray-400 mt-1 px-1">
                        <span>00</span>
                        <span>12</span>
                        <span>23</span>
                      </div>
                    </div>
                  </div>

                  {/* 범위 드롭다운 */}
                  <div className="relative">
                    <select
                      value={timeRangeMinutes}
                      onChange={(e) => setTimeRangeMinutes(Number(e.target.value))}
                      disabled={isPlaying}
                      className="appearance-none bg-transparent text-xs font-medium text-gray-700 dark:text-gray-300 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed pr-4 focus:outline-none"
                    >
                      <option value={10}>±5분</option>
                      <option value={30}>±15분</option>
                      <option value={60}>±30분</option>
                      <option value={120}>±1시간</option>
                      <option value={180}>±1.5시간</option>
                    </select>
                    <svg 
                      className="absolute right-0 top-1/2 transform -translate-y-1/2 w-3 h-3 text-gray-400 pointer-events-none" 
                      fill="none" 
                      stroke="currentColor" 
                      viewBox="0 0 24 24"
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                    </svg>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default RiskReplayMap;