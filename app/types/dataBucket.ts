import type { Crime } from '../lib/supabase';

export interface LoadingProgress {
  currentCount: number;
  isEstimating: boolean;
  estimatedTotal: number;
  currentPage: number;
  status: string;
}

export interface DataBucket {
  id: string; // 고유 ID
  name: string; // 사용자가 지정할 수 있는 이름
  center: { 
    latitude: number; 
    longitude: number;
  };
  radiusKm: number;
  bounds: { 
    minLat: number;
    maxLat: number;
    minLng: number;
    maxLng: number;
  };
  city: string;
  data: Crime[]; // 반경 내 필터링된 데이터
  rawData?: Crime[]; // bounding box 전체 데이터
  loadingProgress: LoadingProgress;
  status: 'pending' | 'loading' | 'completed' | 'error' | 'cancelled' | 'paused';
  error?: string;
  createdAt: Date;
  color: string; // 버킷별 시각적 구분용
  abortController?: AbortController; // 로딩 취소용
  isPausing?: boolean; // 일시정지 플래그 (진짜 취소와 구분)
  pausedAt?: {
    from: number; // 중단된 페이지 위치
    allData: Crime[]; // 지금까지 로드된 데이터
  };
  queuePosition?: number; // 큐에서의 위치 (pending/paused 상태에서 사용)
  limitReached?: boolean; // 20,000개 제한 도달 여부
}

// 두 영역이 겹치는지 확인
export function checkBoundsOverlap(
  bounds1: DataBucket['bounds'],
  bounds2: DataBucket['bounds']
): boolean {
  return !(
    bounds1.maxLat < bounds2.minLat ||
    bounds1.minLat > bounds2.maxLat ||
    bounds1.maxLng < bounds2.minLng ||
    bounds1.minLng > bounds2.maxLng
  );
}

// 버킷 색상 팔레트
export const BUCKET_COLORS = [
  '#3B82F6', // Blue
  '#10B981', // Emerald
  '#F59E0B', // Amber
  '#EF4444', // Red
  '#8B5CF6', // Violet
  '#EC4899', // Pink
  '#14B8A6', // Teal
  '#F97316', // Orange
];

// 사용 가능한 다음 색상 가져오기
export function getNextBucketColor(usedColors: string[]): string {
  const availableColors = BUCKET_COLORS.filter(color => !usedColors.includes(color));
  return availableColors.length > 0 ? availableColors[0] : BUCKET_COLORS[0];
}