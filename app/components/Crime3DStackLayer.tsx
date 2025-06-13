import { SimpleMeshLayer } from '@deck.gl/mesh-layers';
import { SphereGeometry } from '@luma.gl/engine';

interface Crime3DStackLayerProps {
  data: any[];
  categoryColors: Record<string, number[]>;
  getRadiusScale: () => number;
  onHover?: (info: any) => void;
  onClick?: (info: any) => void;
}

export const createCrime3DStackLayer = ({
  data,
  categoryColors,
  getRadiusScale,
  onHover,
  onClick
}: Crime3DStackLayerProps) => {
  console.log('🌐 Creating Crime3DStackLayer with', data.length, 'data points');

  // 구체 geometry 생성 (한 번만 생성)
  const sphereGeometry = new SphereGeometry({
    radius: 1,
    nlat: 16,
    nlong: 16
  });

  return new SimpleMeshLayer({
    id: 'crimes-3d-stack',
    data,
    mesh: sphereGeometry,
    
    // 3D 위치 설정 (스택 위치 또는 기본 높이)
    getPosition: (d: any) => [
      d.stackPosition?.longitude || d.longitude,
      d.stackPosition?.latitude || d.latitude,
      d.stackPosition?.elevation || 50  // 스택 높이 또는 기본 50m
    ],
    
    // 크기 설정
    getScale: (d: any) => {
      const baseRadius = d.risk_score * getRadiusScale() * 0.8; // ScatterplotLayer보다 약간 작게
      return [baseRadius, baseRadius, baseRadius];
    },
    
    // 색상 설정
    getColor: (d: any) => {
      const color = categoryColors[d.risk_category as keyof typeof categoryColors] || [128, 128, 128];
      return [...color, 200] as [number, number, number, number]; // 약간 투명하게
    },
    
    // 회전 (기본값)
    getOrientation: [0, 0, 0],
    
    // 인터랙션
    pickable: true,
    autoHighlight: true,
    
    // 머티리얼 설정
    material: {
      ambient: 0.35,
      diffuse: 0.6,
      shininess: 32,
      specularColor: [255, 255, 255]
    },
    
    onHover,
    onClick
  });
};