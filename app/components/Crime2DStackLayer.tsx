import { ScatterplotLayer } from '@deck.gl/layers';

interface Crime2DStackLayerProps {
  data: any[];
  categoryColors: Record<string, number[]>;
  getRadiusScale: () => number;
  onHover?: (info: any) => void;
  onClick?: (info: any) => void;
}

export const createCrime2DStackLayer = ({
  data,
  categoryColors,
  getRadiusScale,
  onHover,
  onClick
}: Crime2DStackLayerProps) => {
  console.log('🌐 Creating Crime2DStackLayer with', data.length, 'data points');
  
  // 데이터 샘플 검사
  if (data.length > 0) {
    const sample = data[0];
    console.log('📊 Sample data point:', {
      hasStackPosition: !!sample.stackPosition,
      lat: sample.latitude || sample.stackPosition?.latitude,
      lng: sample.longitude || sample.stackPosition?.longitude,
      elev: sample.stackPosition?.elevation
    });
  }

  // ScatterplotLayer 기반 2D 스택 (평면 원들의 Z축 배치)
  return new ScatterplotLayer({
    id: 'crimes-2d-stack',
    data,
    
    // 3D 위치 설정 (스택 위치 또는 기본 높이)
    getPosition: (d: any) => {
      const pos = [
        d.stackPosition?.longitude || d.longitude,
        d.stackPosition?.latitude || d.latitude,
        d.stackPosition?.elevation || 50  // 스택 높이 또는 기본 50m
      ];
      
      // 첫 번째 포인트 로깅
      if (d === data[0]) {
        console.log('🎯 First position:', pos);
      }
      
      return pos;
    },
    
    // 크기 설정
    getRadius: (d: any) => d.risk_score * getRadiusScale() * 0.8,
    
    // 색상 설정  
    getFillColor: (d: any) => {
      const color = categoryColors[d.risk_category as keyof typeof categoryColors] || [128, 128, 128];
      return [...color] as [number, number, number];
    },
    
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
    
    onHover,
    onClick
  });
};