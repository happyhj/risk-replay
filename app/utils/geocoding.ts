interface GeocodingOptions {
  language?: string;
  fallbackToCoords?: boolean;
  includeDirection?: boolean;
}

// 두 지점 간의 방향 계산
function getDirection(fromLat: number, fromLng: number, toLat: number, toLng: number): string {
  const dLat = toLat - fromLat;
  const dLng = toLng - fromLng;
  
  // 각도 계산 (0-360도)
  let angle = Math.atan2(dLng, dLat) * 180 / Math.PI;
  if (angle < 0) angle += 360;
  
  // 8방향으로 변환
  const directions = ['북', '북동', '동', '남동', '남', '남서', '서', '북서'];
  const index = Math.round(angle / 45) % 8;
  
  return directions[index];
}

// 두 지점 간의 거리 계산 (km)
function getDistance(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371; // 지구 반경 (km)
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLng/2) * Math.sin(dLng/2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  return R * c;
}

// 영역(원)이 POI를 얼마나 포함하는지 계산
function calculateCoverage(
  centerLat: number, 
  centerLng: number, 
  radiusKm: number,
  poiLat: number, 
  poiLng: number,
  poiSizeKm: number = 0.3 // POI의 대략적 크기 (기본값)
): number {
  const distance = getDistance(centerLat, centerLng, poiLat, poiLng);
  
  // 영역이 POI를 완전히 포함하는 경우
  if (distance + poiSizeKm <= radiusKm) {
    return 1.0; // 100% 포함
  }
  
  // 영역이 POI와 전혀 겹치지 않는 경우
  if (distance - poiSizeKm >= radiusKm) {
    return 0.0; // 0% 포함
  }
  
  // 부분적으로 겹치는 경우 (간단한 선형 근사)
  const overlap = radiusKm - (distance - poiSizeKm);
  const maxOverlap = poiSizeKm * 2;
  return Math.max(0, Math.min(1, overlap / maxOverlap));
}

export async function getReadableAreaName(
  lat: number,
  lng: number,
  radiusKm: number,
  options: GeocodingOptions = {}
): Promise<string> {
  const { language = 'ko', fallbackToCoords = true, includeDirection = false } = options;
  
  // 클라이언트 사이드에서만 실행되도록 확인
  if (typeof window === 'undefined') {
    return `위치 (${lat.toFixed(3)}, ${lng.toFixed(3)}) ${radiusKm}km`;
  }
  
  const accessToken = process.env.NEXT_PUBLIC_MAPBOX_TOKEN;

  if (!accessToken) {
    console.error('Mapbox access token not found');
    return fallbackToCoords
      ? `위치 (${lat.toFixed(3)}, ${lng.toFixed(3)}) ${radiusKm}km`
      : `선택 지역 ${radiusKm}km`;
  }

  try {
    // Mapbox API는 reverse geocoding에서 limit과 여러 types를 함께 사용할 수 없음
    const url = `https://api.mapbox.com/geocoding/v5/mapbox.places/${lng},${lat}.json?` +
      `access_token=${accessToken}&language=${language}`;
    
    const response = await fetch(url);

    if (!response.ok) {
      const errorText = await response.text();
      console.error('Geocoding API error:', {
        status: response.status,
        statusText: response.statusText,
        error: errorText
      });
      throw new Error(`Geocoding failed: ${response.status} ${response.statusText}`);
    }

    const data = await response.json();

    if (data.features && data.features.length > 0) {
      // POI와 동네 정보 수집 및 커버리지 계산
      const pois = data.features.filter((f: any) => f.place_type.includes('poi'));
      const neighborhoods = data.features.filter((f: any) => f.place_type.includes('neighborhood'));
      const relevantFeatures = [...pois, ...neighborhoods];
      
      if (relevantFeatures.length > 0) {
        // 각 feature에 대해 커버리지 계산
        const featuresWithCoverage = relevantFeatures.map(feature => ({
          feature,
          coverage: calculateCoverage(
            lat, lng, radiusKm,
            feature.center[1], feature.center[0],
            feature.place_type.includes('poi') ? 0.2 : 0.5 // POI는 작게, 동네는 크게
          ),
          distance: getDistance(lat, lng, feature.center[1], feature.center[0])
        })).sort((a, b) => b.coverage - a.coverage); // 커버리지 순으로 정렬
        
        const primaryFeature = featuresWithCoverage[0];
        
        // 80% 이상 포함하면 이름만 표시
        if (primaryFeature.coverage >= 0.8) {
          return primaryFeature.feature.text;
        }
        
        // 50% 이상 포함하면 간단한 표현
        if (primaryFeature.coverage >= 0.5) {
          return `${primaryFeature.feature.text} 일대`;
        }
        
        // 여러 지역에 걸쳐있는지 확인
        const secondaryFeature = featuresWithCoverage[1];
        if (secondaryFeature && 
            secondaryFeature.coverage >= 0.3 && 
            primaryFeature.coverage < 0.7) {
          return `${primaryFeature.feature.text} - ${secondaryFeature.feature.text}`;
        }
        
        // 방향 정보 포함 (부분적으로만 포함하는 경우)
        if (includeDirection && primaryFeature.coverage < 0.5 && primaryFeature.distance < 2) {
          const direction = getDirection(
            primaryFeature.feature.center[1], 
            primaryFeature.feature.center[0], 
            lat, lng
          );
          return `${primaryFeature.feature.text} ${direction}쪽`;
        }
        
        // 기본 표현
        if (radiusKm < 1) {
          return `${primaryFeature.feature.text} 주변`;
        } else {
          return `${primaryFeature.feature.text} 반경 ${radiusKm}km`;
        }
      }
    }

  } catch (error) {
    console.error('Reverse geocoding error:', error);
  }

  // 폴백: 좌표 기반 이름
  if (fallbackToCoords) {
    return `위치 (${lat.toFixed(3)}, ${lng.toFixed(3)}) ${radiusKm}km`;
  }

  return `선택 지역 ${radiusKm}km`;
}

// 영역 이름 중복 체크 및 번호 추가
export function getUniqueAreaName(baseName: string, existingNames: string[]): string {
  if (!existingNames.includes(baseName)) {
    return baseName;
  }

  // 이미 존재하는 이름이면 번호 추가
  let counter = 2;
  let newName = `${baseName} ${counter}`;
  
  while (existingNames.includes(newName)) {
    counter++;
    newName = `${baseName} ${counter}`;
  }

  return newName;
}