// 두 점 사이의 거리 계산 (Haversine formula)
export function calculateDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000; // 지구 반지름 (미터)
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = 
    Math.sin(dLat/2) * Math.sin(dLat/2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * 
    Math.sin(dLon/2) * Math.sin(dLon/2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  return R * c;
}

// 근접한 범죄들을 클러스터링
export function clusterCrimesByProximity(crimes: any[], thresholdMeters: number = 50) {
  const clusters: any[][] = [];
  const processed = new Set<string>();

  crimes.forEach((crime, index) => {
    if (processed.has(crime.id)) return;

    const cluster = [crime];
    processed.add(crime.id);

    // 현재 범죄와 가까운 다른 범죄들 찾기
    crimes.forEach((otherCrime, otherIndex) => {
      if (index === otherIndex || processed.has(otherCrime.id)) return;

      const distance = calculateDistance(
        crime.latitude, crime.longitude,
        otherCrime.latitude, otherCrime.longitude
      );

      if (distance <= thresholdMeters) {
        cluster.push(otherCrime);
        processed.add(otherCrime.id);
      }
    });

    clusters.push(cluster);
  });

  return clusters;
}

// 클러스터 내에서 스택 위치 계산
export function calculateStackPositions(cluster: any[], stackHeightMeters: number = 50) {
  // 시간순으로 정렬 (오래된 것부터 아래에)
  const sorted = cluster.sort((a, b) => 
    new Date(a.offense_datetime).getTime() - new Date(b.offense_datetime).getTime()
  );

  // 클러스터의 중심 좌표 계산
  const centerLat = cluster.reduce((sum, crime) => sum + crime.latitude, 0) / cluster.length;
  const centerLng = cluster.reduce((sum, crime) => sum + crime.longitude, 0) / cluster.length;

  return sorted.map((crime, index) => ({
    ...crime,
    stackPosition: {
      latitude: centerLat,
      longitude: centerLng,
      elevation: index * stackHeightMeters, // 50m 간격으로 쌓기
      stackIndex: index,
      totalInStack: cluster.length
    }
  }));
}

// 클러스터링된 데이터를 3D 스택 데이터로 변환
export function generateStackedCrimeData(crimes: any[], proximityThreshold: number = 50, stackHeight: number = 50) {
  const clusters = clusterCrimesByProximity(crimes, proximityThreshold);
  const stackedData: any[] = [];

  clusters.forEach(cluster => {
    const stackedCrimes = calculateStackPositions(cluster, stackHeight);
    stackedData.push(...stackedCrimes);
  });

  return stackedData;
}