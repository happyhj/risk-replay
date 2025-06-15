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
  const processed = new Set<number>(); // 인덱스 기반으로 변경

  console.log(`🔬 Starting clustering of ${crimes.length} crimes`);

  for (let i = 0; i < crimes.length; i++) {
    if (processed.has(i)) {
      // 이미 처리된 범죄는 건너뛰기
      continue;
    }

    const crime = crimes[i];
    const cluster = [crime];
    processed.add(i);

    // 현재 범죄와 가까운 다른 범죄들 찾기
    for (let j = i + 1; j < crimes.length; j++) {
      if (processed.has(j)) continue;

      const otherCrime = crimes[j];
      const distance = calculateDistance(
        crime.latitude, crime.longitude,
        otherCrime.latitude, otherCrime.longitude
      );

      if (distance <= thresholdMeters) {
        cluster.push(otherCrime);
        processed.add(j);
      }
    }

    clusters.push(cluster);
    
    // 클러스터 생성 로깅
    if (i < 10 || cluster.length > 1) {
      console.log(`  Cluster ${clusters.length}: ${cluster.length} crimes, processed: ${processed.size}/${crimes.length}`);
    }
    
    // 모든 범죄가 처리되었으면 종료
    if (processed.size === crimes.length) {
      console.log(`  🎯 All crimes processed at cluster ${clusters.length}`);
      break;
    }
  }

  console.log(`✅ Clustering complete: ${clusters.length} clusters, processed: ${processed.size}/${crimes.length}`);
  return clusters;
}

// 클러스터 내에서 스택 위치 계산
export function calculateStackPositions(cluster: any[], stackHeightMeters: number = 50) {
  console.log(`📚 Calculating stack positions for cluster of ${cluster.length} crimes`);
  
  // 시간순으로 정렬 (오래된 것부터 아래에)
  const sorted = cluster.sort((a, b) => 
    new Date(a.offense_datetime).getTime() - new Date(b.offense_datetime).getTime()
  );

  // 클러스터의 중심 좌표 계산
  const centerLat = cluster.reduce((sum, crime) => sum + crime.latitude, 0) / cluster.length;
  const centerLng = cluster.reduce((sum, crime) => sum + crime.longitude, 0) / cluster.length;

  console.log(`  📍 Cluster center: ${centerLat.toFixed(6)}, ${centerLng.toFixed(6)}`);

  const result = sorted.map((crime, index) => {
    // 구체 반지름 계산 (대략적으로 risk_score * 20으로 추정)
    const sphereRadius = crime.risk_score * 20;
    const elevation = (index * stackHeightMeters) + sphereRadius;
    
    if (index < 5 || index === sorted.length - 1) {
      // 주의: crime.id는 항상 null임
      console.log(`    Stack ${index}: elev=${elevation.toFixed(1)}m, lat=${crime.latitude.toFixed(6)}, lng=${crime.longitude.toFixed(6)}`);
    }
    
    return {
      ...crime,
      stackPosition: {
        latitude: centerLat,
        longitude: centerLng,
        elevation: elevation,
        stackIndex: index,
        totalInStack: cluster.length,
        sphereRadius // 디버깅용
      }
    };
  });

  console.log(`  ✅ Generated ${result.length} stacked positions`);
  return result;
}

// 클러스터링된 데이터를 3D 스택 데이터로 변환
export function generateStackedCrimeData(crimes: any[], proximityThreshold: number = 50, stackHeight: number = 50) {
  const clusters = clusterCrimesByProximity(crimes, proximityThreshold);
  const stackedData: any[] = [];

  console.log(`Clustering ${crimes.length} crimes with ${proximityThreshold}m threshold`);
  console.log(`Found ${clusters.length} clusters`);
  
  // 클러스터 크기 분포 로깅
  const clusterSizes = clusters.map(c => c.length);
  const maxClusterSize = Math.max(...clusterSizes);
  const avgClusterSize = clusterSizes.reduce((a, b) => a + b, 0) / clusterSizes.length;
  
  console.log(`Cluster sizes: max=${maxClusterSize}, avg=${avgClusterSize.toFixed(1)}`);
  console.log(`Clusters with >1 crime: ${clusters.filter(c => c.length > 1).length}`);

  clusters.forEach((cluster, index) => {
    const stackedCrimes = calculateStackPositions(cluster, stackHeight);
    stackedData.push(...stackedCrimes);
    
    if (cluster.length > 5) {
      console.log(`Large cluster ${index}: ${cluster.length} crimes at`, 
        cluster[0].latitude.toFixed(4), cluster[0].longitude.toFixed(4));
    }
  });

  return stackedData;
}