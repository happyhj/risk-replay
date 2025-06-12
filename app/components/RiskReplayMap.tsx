"use client"

import React, { useState, useEffect } from 'react';
import DeckGL from '@deck.gl/react';
import { ScatterplotLayer } from '@deck.gl/layers';
import { Map } from '@vis.gl/react-mapbox';

import { useCrimes } from '../hooks/useCrimes';

// 범죄 카테고리별 색상
const categoryColors = {
  'VIO': [255, 68, 68],    // 폭력 - 빨강
  'SEX': [204, 0, 0],      // 성범죄 - 진한 빨강
  'ROB': [255, 102, 0],    // 강도 - 주황
  'BUR': [255, 153, 0],    // 침입절도 - 연한 주황
  'THF': [255, 204, 0],    // 절도 - 노랑
  'VEH': [255, 136, 0],    // 차량범죄 - 오렌지
  'WPN': [255, 51, 102],   // 무기관련 - 분홍
  'DRG': [153, 102, 255],  // 마약관련 - 보라
  'FRD': [102, 153, 255],  // 사기범죄 - 파랑
  'PUB': [153, 204, 255],  // 공공질서 - 연한 파랑
  'OTH': [153, 153, 153]   // 기타 - 회색
};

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

  // 데이터 가져오기 훅
  const { crimes, loading, error, fetchCrimes } = useCrimes();

  // 검색 버튼 핸들러
  const handleSearchThisArea = () => {
    const bounds = calculateBounds();
    fetchCrimes(selectedCity, bounds);
    setViewportChanged(false);
  };

  // 뷰포트 변경 감지
  useEffect(() => {
    setViewportChanged(true);
  }, [viewState]);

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

  // 범죄 데이터 레이어
  const scatterplotLayer = new ScatterplotLayer({
    id: 'crimes',
    data: crimes,
    getPosition: (d: any) => [d.longitude, d.latitude],
    getRadius: (d: any) => d.risk_score * getRadiusScale(),
    getFillColor: (d: any) => (categoryColors[d.risk_category as keyof typeof categoryColors] || [128, 128, 128]) as [number, number, number],
    getLineColor: [255, 255, 255],
    getLineWidth: 1,
    radiusMinPixels: 5,
    radiusMaxPixels: 30,
    radiusScale: 1,
    filled: true,
    stroked: true,
    pickable: true,
    autoHighlight: true,
    highlightColor: [255, 255, 255, 100],
    opacity: 0.8,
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
  });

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

  return (
    <div className="w-full h-screen relative">
      {/* 검색 버튼 */}
      {viewportChanged && crimes.length > 0 && (
        <div className="absolute top-4 left-1/2 transform -translate-x-1/2 z-20">
          <button
            onClick={handleSearchThisArea}
            className="bg-white hover:bg-gray-100 text-gray-800 font-medium py-2 px-4 rounded-lg shadow-lg flex items-center space-x-2"
            disabled={loading}
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <span>{loading ? '검색 중...' : '이 지역 검색'}</span>
          </button>
        </div>
      )}

      {/* 범죄 상세정보 팝업 */}
      {selectedCrime && (
        <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 z-30 bg-white rounded-lg shadow-2xl p-6 max-w-md w-full mx-4">
          <div className="flex justify-between items-start mb-4">
            <h2 className="text-xl font-bold">범죄 상세정보</h2>
            <button
              onClick={() => setSelectedCrime(null)}
              className="text-gray-400 hover:text-gray-600"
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
              <span className="font-medium">{selectedCrime.risk_category}</span>
            </div>
            
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <span className="text-gray-500">범죄 유형</span>
                <p className="font-medium">{selectedCrime.offense_category}</p>
              </div>
              <div>
                <span className="text-gray-500">위험도</span>
                <p className="font-medium text-red-600">{selectedCrime.risk_score.toFixed(2)}</p>
              </div>
              <div>
                <span className="text-gray-500">발생 일시</span>
                <p className="font-medium">{formatDateTime(selectedCrime.offense_datetime)}</p>
              </div>
              <div>
                <span className="text-gray-500">도시</span>
                <p className="font-medium capitalize">{selectedCrime.city}</p>
              </div>
            </div>
            
            <div>
              <span className="text-gray-500 text-sm">위치</span>
              <p className="font-medium">{selectedCrime.block_address || '주소 정보 없음'}</p>
              {selectedCrime.neighborhood && (
                <p className="text-sm text-gray-600">지역: {selectedCrime.neighborhood}</p>
              )}
              {selectedCrime.borough && (
                <p className="text-sm text-gray-600">자치구: {selectedCrime.borough}</p>
              )}
              <p className="text-xs text-gray-400 mt-1">
                좌표: {selectedCrime.latitude.toFixed(6)}, {selectedCrime.longitude.toFixed(6)}
              </p>
            </div>
            
            <div className="pt-3 border-t">
              <p className="text-xs text-gray-500">
                ID: {selectedCrime.id}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* 컨트롤 패널 */}
      <div className="absolute top-4 left-4 z-10 bg-white rounded-lg shadow-lg p-4">
        <h1 className="text-xl font-bold mb-4">Risk Replay</h1>
        
        {/* 도시 선택 */}
        <div className="mb-4">
          <label className="block text-sm font-medium mb-2">도시 선택</label>
          <select 
            value={selectedCity}
            onChange={(e) => handleCityChange(e.target.value)}
            className="w-full p-2 border rounded"
          >
            <option value="seattle">시애틀</option>
            <option value="nyc">뉴욕</option>
          </select>
        </div>

        {/* 범례 */}
        <div className="mb-4">
          <h3 className="text-sm font-medium mb-2">범죄 유형</h3>
          <div className="space-y-1 text-xs">
            <div className="flex items-center">
              <div className="w-3 h-3 rounded-full mr-2" style={{backgroundColor: `rgb(${categoryColors.VIO.join(',')})`}}></div>
              폭력범죄
            </div>
            <div className="flex items-center">
              <div className="w-3 h-3 rounded-full mr-2" style={{backgroundColor: `rgb(${categoryColors.THF.join(',')})`}}></div>
              절도
            </div>
            <div className="flex items-center">
              <div className="w-3 h-3 rounded-full mr-2" style={{backgroundColor: `rgb(${categoryColors.BUR.join(',')})`}}></div>
              침입절도
            </div>
          </div>
        </div>

        {/* 통계 */}
        <div className="text-sm">
          {loading ? (
            <div className="text-blue-600">데이터 로딩 중...</div>
          ) : error ? (
            <div className="text-red-600">에러: {error}</div>
          ) : crimes.length > 0 ? (
            <>
              <div>총 범죄: {crimes.length}건</div>
              <div className="text-gray-500">2025.04.01 ~ 04.02</div>
            </>
          ) : (
            <div className="text-gray-500">
              검색 버튼을 눌러 데이터를 가져오세요
            </div>
          )}
        </div>
        
        {/* 초기 검색 버튼 */}
        {crimes.length === 0 && !loading && (
          <button
            onClick={handleSearchThisArea}
            className="mt-3 w-full bg-blue-600 hover:bg-blue-700 text-white font-medium py-2 px-4 rounded flex items-center justify-center space-x-2"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <span>이 지역 검색</span>
          </button>
        )}
      </div>

      {/* 지도 */}
      <DeckGL
        viewState={viewState}
        onViewStateChange={(evt) => setViewState(evt.viewState as typeof viewState)}
        controller={true}
        layers={[scatterplotLayer]}
      >
        <Map
          mapboxAccessToken={process.env.NEXT_PUBLIC_MAPBOX_TOKEN}
          mapStyle="mapbox://styles/mapbox/dark-v10"
        />
      </DeckGL>
    </div>
  );
};

export default RiskReplayMap;