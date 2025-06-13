import { SimpleMeshLayer } from '@deck.gl/mesh-layers';
import { SphereGeometry } from '@luma.gl/engine';

interface CrimeStackLayerProps {
  data: any[];
  categoryColors: Record<string, number[]>;
  getRadiusScale: () => number;
  onHover?: (info: any) => void;
  onClick?: (info: any) => void;
}

export const createCrimeStackLayer = ({
  data,
  categoryColors,
  getRadiusScale,
  onHover,
  onClick
}: CrimeStackLayerProps) => {
  // 구체 geometry 생성 (한 번만 생성)
  const sphereGeometry = new SphereGeometry({
    radius: 1,
    nlat: 16,
    nlong: 16
  });

  return new SimpleMeshLayer({
    id: 'crimes-stack',
    data,
    mesh: sphereGeometry,
    
    // 3D 위치 설정 (고정 높이 50m)
    getPosition: (d: any) => [
      d.longitude,
      d.latitude,
      50  // 모든 구체를 50m 높이에 배치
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