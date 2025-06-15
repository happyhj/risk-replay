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
  const [viewportChanged, setViewportChanged] = useState(false);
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
  const [showBoundingBoxes, setShowBoundingBoxes] = useState(true); // bounding box 표시 여부

  // 스택 모드일 때 카메라 각도 자동 조정
  React.useEffect(() => {
    if (viewMode === '2d-stack' || viewMode === '3d-stack') {
      setViewState(prev => ({ ...prev, pitch: 45 }));
    } else {
      setViewState(prev => ({ ...prev, pitch: 0 }));
    }
  }, [viewMode]);

  // bounds 계산 함수
  const calculateBounds = () => {
    const { longitude, latitude, zoom } = viewState;
    
    // 줌 레벨에 따른 대략적인 범위 계산
    const latRange = 180 / Math.pow(2, zoom) * 2;
    const lngRange = 360 / Math.pow(2, zoom) * 3;
    
    return {
      minLat: latitude - latRange / 2,
      maxLat: latitude + latRange / 2,
      minLng: longitude - lngRange / 2,
      maxLng: longitude + lngRange / 2
    };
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

  // 현재 활성 버킷
  const activeBucket = buckets.find(b => b.id === activeBucketId);
  const allCrimes = getAllCrimesFromBuckets(showBoundingBoxes); // showBoundingBoxes에 따라 다른 데이터
  const loading = buckets.some(b => b.status === 'loading');
  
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
    
    // 카테고리 필터링 (선택된 카테고리가 있을 때만)
    if (selectedCategories.size > 0) {
      filtered = filtered.filter(crime => selectedCategories.has(crime.risk_category));
    }
    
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

  // 활성 버킷의 시간 및 카테고리 필터링된 데이터 (통계용)
  const filteredCrimesInActiveBucket = React.useMemo(() => {
    if (!activeBucket || activeBucket.status !== 'completed') return [];
    
    // showBoundingBoxes에 따라 다른 데이터 사용
    const sourceData = showBoundingBoxes ? (activeBucket.rawData || activeBucket.data) : activeBucket.data;
    let filtered = sourceData;
    
    // 카테고리 필터링 (선택된 카테고리가 있을 때만)
    if (selectedCategories.size > 0) {
      filtered = filtered.filter(crime => selectedCategories.has(crime.risk_category));
    }
    
    // 시간 필터링
    if (!showAllTime) {
      filtered = filtered.filter(crime => {
        const crimeDate = new Date(crime.offense_datetime);
        const crimeHour = crimeDate.getHours();
        const crimeMinutes = crimeDate.getMinutes();
        
        // 선택된 시간을 분으로 변환 (selectedMinute 포함)
        const selectedTotalMinutes = selectedHour * 60 + selectedMinute;
        const crimeTotalMinutes = crimeHour * 60 + crimeMinutes;
        
        const halfRange = timeRangeMinutes / 2;
        const startMinutes = selectedTotalMinutes - halfRange;
        const endMinutes = selectedTotalMinutes + halfRange;
        
        if (startMinutes < 0) {
          return crimeTotalMinutes >= (1440 + startMinutes) || crimeTotalMinutes <= endMinutes;
        } else if (endMinutes >= 1440) {
          return crimeTotalMinutes >= startMinutes || crimeTotalMinutes <= (endMinutes - 1440);
        } else {
          return crimeTotalMinutes >= startMinutes && crimeTotalMinutes <= endMinutes;
        }
      });
    }
    
    return filtered;
  }, [activeBucket, selectedCategories, showAllTime, selectedHour, selectedMinute, timeRangeMinutes, showBoundingBoxes]);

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
      setViewportChanged(false);
      
      // 큐에 추가되었다는 피드백
      if (isCurrentlyLoading) {
        // 간단한 알림 (나중에 토스트로 교체 가능)
        console.log('새 영역이 대기열에 추가되었습니다.');
      }
    } catch (error) {
      alert(error instanceof Error ? error.message : '영역 생성 실패');
    }
  };

  // 뷰포트 변경 감지
  useEffect(() => {
    setViewportChanged(true);
  }, [viewState]);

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
    getFillColor: [100, 100, 255, 50],
    getLineColor: [100, 100, 255, 200],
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
    getFillColor: [100, 100, 255, 30], // 파란색 반투명
    getLineColor: [100, 100, 255, 150], // 파란색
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

  // HEX 색상을 RGB 배열로 변환
  const hexToRgb = (hex: string): [number, number, number] => {
    const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
    return result ? [
      parseInt(result[1], 16),
      parseInt(result[2], 16),
      parseInt(result[3], 16)
    ] : [128, 128, 128];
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
      {/* 검색 버튼 */}
      {viewportChanged && (
        <div className="absolute top-4 left-1/2 transform -translate-x-1/2 z-20">
          <button
            onClick={handleSearchThisArea}
            className="bg-white hover:bg-gray-100 text-gray-800 font-medium py-2 px-4 rounded-lg shadow-lg flex items-center space-x-2"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
            <span>{loading ? '새 영역 추가 (대기열에 추가)' : '새 영역 추가'}</span>
          </button>
        </div>
      )}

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

      {/* 컨트롤 패널 */}
      <div className="absolute top-4 left-4 z-10 bg-white dark:bg-gray-800 rounded-lg shadow-lg p-4">
        <h1 className="text-xl font-bold mb-4 text-gray-900 dark:text-white">Risk Replay</h1>
        
        {/* 도시 선택 */}
        <div className="mb-4">
          <label className="block text-sm font-medium mb-2 text-gray-700 dark:text-gray-300">도시 선택</label>
          <select 
            value={selectedCity}
            onChange={(e) => handleCityChange(e.target.value)}
            className="w-full p-2 border rounded bg-white dark:bg-gray-700 text-gray-900 dark:text-white border-gray-300 dark:border-gray-600"
          >
            <option value="seattle">시애틀</option>
            <option value="nyc">뉴욕</option>
          </select>
        </div>

        {/* 검색 반경 설정 */}
        <div className="mb-4">
          <label className="block text-sm font-medium mb-2 text-gray-700 dark:text-gray-300">
            검색 반경: {searchRadius}km
          </label>
          <input
            type="range"
            min="0.4"
            max="1"
            step="0.1"
            value={searchRadius}
            onChange={(e) => {
              setSearchRadius(Number(e.target.value));
              setViewportChanged(true);
            }}
            className="w-full"
          />
          <div className="flex justify-between text-xs text-gray-500 mt-1">
            <span>0.4km</span>
            <span>0.7km</span>
            <span>1km</span>
          </div>
        </div>

        {/* 시각화 모드 선택 */}
        <div className="mb-4">
          <h3 className="text-sm font-medium mb-2 text-gray-700 dark:text-gray-300">시각화 모드</h3>
          <div className="space-y-1">
            <label className="flex items-center cursor-pointer">
              <input
                type="radio"
                name="viewMode"
                value="flat"
                checked={viewMode === 'flat'}
                onChange={(e) => setViewMode(e.target.value as 'flat' | '2d-stack' | '3d-stack')}
                className="mr-2 text-blue-600"
              />
              <span className="text-sm text-gray-600 dark:text-gray-400">평면 보기</span>
            </label>
            <label className="flex items-center cursor-pointer">
              <input
                type="radio"
                name="viewMode"
                value="2d-stack"
                checked={viewMode === '2d-stack'}
                onChange={(e) => setViewMode(e.target.value as 'flat' | '2d-stack' | '3d-stack')}
                className="mr-2 text-blue-600"
              />
              <span className="text-sm text-gray-600 dark:text-gray-400">2D 스택 보기</span>
            </label>
            <label className="flex items-center cursor-pointer">
              <input
                type="radio"
                name="viewMode"
                value="3d-stack"
                checked={viewMode === '3d-stack'}
                onChange={(e) => setViewMode(e.target.value as 'flat' | '2d-stack' | '3d-stack')}
                className="mr-2 text-blue-600"
              />
              <span className="text-sm text-gray-600 dark:text-gray-400">3D 구체 스택</span>
            </label>
          </div>
        </div>

        {/* bounding box 및 전체 데이터 표시 토글 */}
        <div className="mb-4">
          <label className="flex items-center cursor-pointer">
            <input
              type="checkbox"
              checked={showBoundingBoxes}
              onChange={(e) => setShowBoundingBoxes(e.target.checked)}
              className="mr-2 text-blue-600"
            />
            <span className="text-sm text-gray-600 dark:text-gray-400">검사 영역 및 전체 데이터 표시</span>
          </label>
          <div className="text-xs text-gray-500 dark:text-gray-500 mt-1 ml-6">
            {showBoundingBoxes 
              ? '사각형 영역과 수집된 모든 데이터를 표시합니다'
              : '원형 반경 내 데이터만 표시합니다'
            }
          </div>
        </div>

        {/* 범죄 유형 필터 */}
        <div className="mb-4">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-sm font-medium text-gray-700 dark:text-gray-300">범죄 유형</h3>
            <button
              onClick={toggleAllCategories}
              className="text-xs text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300"
            >
              {selectedCategories.size === crimeCategories.length ? '모두 해제' : '모두 선택'}
            </button>
          </div>
          <div className="text-xs mb-2">
            {selectedCategories.size > 0 ? (
              <span className="text-gray-500 dark:text-gray-400">
                {selectedCategories.size}/{crimeCategories.length} 선택됨
              </span>
            ) : (
              <span className="text-red-600 dark:text-red-400">
                ⚠️ 카테고리를 선택하세요
              </span>
            )}
          </div>
          <div className="grid grid-cols-2 gap-1 text-xs max-h-32 overflow-y-auto">
            {crimeCategories.map(category => (
              <label
                key={category.code}
                className="flex items-center cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-700 p-1 rounded"
              >
                <input
                  type="checkbox"
                  checked={selectedCategories.has(category.code)}
                  onChange={() => toggleCategory(category.code)}
                  className="mr-2 w-3 h-3 rounded border-gray-300 dark:border-gray-600 text-blue-600 focus:ring-blue-500 dark:focus:ring-blue-400"
                />
                <div 
                  className="w-3 h-3 rounded-full mr-2 flex-shrink-0" 
                  style={{backgroundColor: `rgb(${category.color.join(',')})`}}
                />
                <span className="text-gray-600 dark:text-gray-400 truncate">{category.name}</span>
              </label>
            ))}
          </div>
        </div>

        {/* 통계 */}
        <div className="text-sm text-gray-700 dark:text-gray-300">
          {buckets.length > 0 ? (
            <>
              <div className="space-y-1">
                <div>활성 영역: {buckets.length}개</div>
                {activeBucket && activeBucket.status === 'completed' && (
                  <>
                    <div>현재 영역: {filteredCrimesInActiveBucket.length}건 
                      <span className="text-xs text-gray-500 dark:text-gray-400">
                        ({showBoundingBoxes ? '전체' : '반경 내'})
                      </span>
                    </div>
                    <div>모든 영역: {filteredCrimes.length}건</div>
                    {showBoundingBoxes && activeBucket.data && activeBucket.rawData && (
                      <div className="text-xs text-gray-500 dark:text-gray-400">
                        반경 내: {activeBucket.data.length}건 / 전체: {activeBucket.rawData.length}건
                      </div>
                    )}
                  </>
                )}
                <div className="text-gray-500 dark:text-gray-400">검색 반경 {searchRadius}km</div>
                <div className="text-gray-500 dark:text-gray-400">
                  카테고리: {selectedCategories.size}/{crimeCategories.length}개
                </div>
                <div className="text-gray-500 dark:text-gray-400">
                  모드: {viewMode === 'flat' ? '평면' : viewMode === '2d-stack' ? '2D 스택' : '3D 구체'}
                </div>
                {!showAllTime && (
                  <div className="text-gray-500 dark:text-gray-400">
                    {String(selectedHour).padStart(2, '0')}:00 ±{timeRangeMinutes/2}분
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="text-gray-500 dark:text-gray-400">
              + 버튼을 눌러 새 영역을 추가하세요
            </div>
          )}
        </div>
        
        {/* 초기 검색 버튼 */}
        {buckets.length === 0 && !loading && (
          <button
            onClick={handleSearchThisArea}
            className="mt-3 w-full bg-blue-600 hover:bg-blue-700 text-white font-medium py-2 px-4 rounded flex items-center justify-center space-x-2"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
            <span>새 영역 추가</span>
          </button>
        )}
      </div>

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

      {/* 시간 필터 패널 - 우측 하단 컴팩트 */}
      <div className="absolute bottom-4 right-4 z-10 bg-white dark:bg-gray-800 rounded-lg shadow-lg p-3 w-80">
        <div className="space-y-3">
          {/* 전체 표시 체크박스 */}
          <div className="flex items-center space-x-2">
            <input
              type="checkbox"
              id="showAllTime"
              checked={showAllTime}
              onChange={(e) => setShowAllTime(e.target.checked)}
              className="rounded"
            />
            <label htmlFor="showAllTime" className="text-sm font-medium text-gray-700 dark:text-gray-300">
              전체 시간 표시
            </label>
          </div>

          {!showAllTime && (
            <>
              {/* 재생 컨트롤 */}
              <div className="mb-3">
                <div className="flex items-center space-x-2 mb-2">
                  <button
                    onClick={togglePlayback}
                    className={`px-3 py-2 rounded text-sm font-medium ${
                      isPlaying 
                        ? 'bg-red-500 hover:bg-red-600 text-white' 
                        : 'bg-blue-500 hover:bg-blue-600 text-white'
                    }`}
                  >
                    {isPlaying ? '⏸️ 정지' : '▶️ 재생'}
                  </button>
                  <span className="text-xs text-gray-500 dark:text-gray-400">
                    {isPlaying ? '24초 타임랩스 재생 중' : '24시간을 24초에'}
                  </span>
                </div>
                {/* 시간대 표시 */}
                <div className="flex items-center space-x-2">
                  <span className="text-lg">{getTimeLabel(selectedHour).emoji}</span>
                  <span className="text-sm font-medium text-gray-700 dark:text-gray-300">{getTimeLabel(selectedHour).label}</span>
                </div>
              </div>

              {/* 시간 슬라이더 */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-sm font-medium text-gray-700 dark:text-gray-300">
                    시간: {String(selectedHour).padStart(2, '0')}:{String(Math.floor(selectedMinute)).padStart(2, '0')}
                  </label>
                  <span className="text-xs text-gray-500 dark:text-gray-400">
                    ±{timeRangeMinutes/2}분
                  </span>
                </div>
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
                  className="w-full disabled:opacity-50"
                />
                <div className="flex justify-between text-xs text-gray-400 mt-1">
                  <span>00:00</span>
                  <span>12:00</span>
                  <span>23:59</span>
                </div>
              </div>

              {/* 시간 범위 슬라이더 */}
              <div>
                <label className="block text-sm font-medium mb-1 text-gray-700 dark:text-gray-300">
                  범위: ±{timeRangeMinutes/2}분
                </label>
                <input
                  type="range"
                  min="10"
                  max="180"
                  step="10"
                  value={timeRangeMinutes}
                  onChange={(e) => setTimeRangeMinutes(Number(e.target.value))}
                  disabled={isPlaying}
                  className="w-full disabled:opacity-50"
                />
                <div className="flex justify-between text-xs text-gray-400 mt-1">
                  <span>±5분</span>
                  <span>±1시간</span>
                  <span>±1.5시간</span>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default RiskReplayMap;