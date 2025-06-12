"use client"

import React, { useState } from 'react';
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

  // useCrimes 훅 사용 - 훨씬 깔끔!
  const { crimes, loading, error } = useCrimes(selectedCity);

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

  // 범죄 데이터 레이어
  const scatterplotLayer = new ScatterplotLayer({
    id: 'crimes',
    data: crimes,
    getPosition: (d: any) => [d.longitude, d.latitude],
    getRadius: (d: any) => Math.max(30, d.risk_score * 100),
    getFillColor: (d: any) => categoryColors[d.risk_category as keyof typeof categoryColors] || [128, 128, 128],
    getLineColor: [255, 255, 255],
    getLineWidth: 2,
    radiusMinPixels: 10,
    radiusMaxPixels: 50,
    pickable: true,
    onHover: (info: any) => {
      if (info.object) {
        console.log('Crime hovered:', info.object);
      }
    },
    onClick: (info: any) => {
      if (info.object) {
        alert(`범죄 유형: ${info.object.offense_category}\n위험도: ${info.object.risk_score}\n주소: ${info.object.block_address || '정보 없음'}`);
      }
    }
  });

  return (
    <div className="w-full h-screen relative">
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
          ) : (
            <>
              <div>총 범죄: {crimes.length}건</div>
              <div className="text-gray-500">실제 데이터</div>
            </>
          )}
        </div>
      </div>

      {/* 지도 */}
      <DeckGL
        viewState={viewState}
        onViewStateChange={({viewState}) => setViewState(viewState)}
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