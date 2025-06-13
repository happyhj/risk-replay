import { ScatterplotLayer } from '@deck.gl/layers';

interface CrimeScatterLayerProps {
  data: any[];
  categoryColors: Record<string, number[]>;
  getRadiusScale: () => number;
  onHover?: (info: any) => void;
  onClick?: (info: any) => void;
}

export const createCrimeScatterLayer = ({
  data,
  categoryColors,
  getRadiusScale,
  onHover,
  onClick
}: CrimeScatterLayerProps) => {
  return new ScatterplotLayer({
    id: 'crimes-scatter',
    data,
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
    onHover,
    onClick
  });
};