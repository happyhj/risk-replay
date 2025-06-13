// hooks/useCrimes.ts
import { useState } from 'react'
import { supabase } from '../lib/supabase'
import type { Crime } from '../lib/supabase'

export const useCrimes = () => {
  const [allCrimes, setAllCrimes] = useState<Crime[]>([]) // 바운딩 박스 내 모든 범죄
  const [crimesInRadius, setCrimesInRadius] = useState<Crime[]>([]) // 반경 내 범죄
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loadingProgress, setLoadingProgress] = useState({
    currentCount: 0,
    isEstimating: true,
    estimatedTotal: 0,
    currentPage: 0,
    status: ''
  })

  const fetchCrimes = async (city: string, center: {
    latitude: number,
    longitude: number,
    radiusKm: number
  }) => {
    setLoading(true)
    setError(null) // 에러 상태 리셋
    setLoadingProgress({
      currentCount: 0,
      isEstimating: true,
      estimatedTotal: 0,
      currentPage: 0,
      status: '검색 준비 중...'
    })
    try {
      // 반경을 위도/경도 차이로 변환 (대략적인 계산)
      // 1도 = 약 111km
      const latDelta = center.radiusKm / 111;
      const lngDelta = center.radiusKm / (111 * Math.cos(center.latitude * Math.PI / 180));

      const bounds = {
        minLat: center.latitude - latDelta,
        maxLat: center.latitude + latDelta,
        minLng: center.longitude - lngDelta,
        maxLng: center.longitude + lngDelta
      };

      console.log(`Fetching crimes for city: ${city}, center:`, center, 'bounds:', bounds)

      setLoadingProgress(prev => ({ ...prev, status: '첫 번째 페이지 조회 중...' }))

      // Pagination을 통해 모든 데이터 가져오기
      const allData: Crime[] = [];
      let from = 0;
      const pageSize = 1000;
      let hasMore = true;

      while (hasMore) {
        let pageData = null;
        let retryCount = 0;
        const maxRetries = 3;

        // 재시도 로직
        while (retryCount <= maxRetries) {
          try {
            const query = supabase
              .from('crimes')
              .select('*')
              .eq('city', city)
              .gte('latitude', bounds.minLat)
              .lte('latitude', bounds.maxLat)
              .gte('longitude', bounds.minLng)
              .lte('longitude', bounds.maxLng)
              .range(from, from + pageSize - 1);

            const { data, error } = await query;

            if (error) throw error;

            pageData = data;
            break; // 성공하면 재시도 루프 탈출

          } catch (err) {
            retryCount++;
            const waitTime = Math.pow(2, retryCount) * 1000; // 1초, 2초, 4초, 8초 대기
            
            if (retryCount <= maxRetries) {
              console.warn(`Page ${from}-${from + pageSize - 1} failed (attempt ${retryCount}/${maxRetries + 1}), retrying in ${waitTime}ms...`);
              await new Promise(resolve => setTimeout(resolve, waitTime));
            } else {
              console.error(`Failed to fetch page ${from}-${from + pageSize - 1} after ${maxRetries + 1} attempts`);
              throw err;
            }
          }
        }

        if (pageData && pageData.length > 0) {
          allData.push(...pageData);
          console.log(`Fetched page: ${from}-${from + pageData.length - 1}, total so far: ${allData.length}`);
          
          const currentPage = Math.floor(from / pageSize) + 1;
          
          // 첫 번째 페이지 후 추정치 계산
          if (currentPage === 1 && pageData.length === pageSize) {
            // 첫 번째 페이지가 가득 찼다면, 더 많은 데이터가 있을 것으로 추정
            setLoadingProgress({
              currentCount: allData.length,
              isEstimating: true,
              estimatedTotal: Math.min(allData.length * 3, 10000), // 보수적 추정
              currentPage,
              status: '데이터 조회 중...'
            });
          } else {
            // 추정치를 점진적으로 조정
            const estimatedTotal = pageData.length < pageSize 
              ? allData.length // 마지막 페이지면 현재 개수가 총 개수
              : Math.min(allData.length * 1.5, 10000); // 아니면 조금 더 보수적으로
              
            setLoadingProgress({
              currentCount: allData.length,
              isEstimating: pageData.length === pageSize,
              estimatedTotal,
              currentPage,
              status: pageData.length < pageSize ? '데이터 처리 중...' : '데이터 조회 중...'
            });
          }
          
          // 페이지 크기보다 적게 받았다면 마지막 페이지
          if (pageData.length < pageSize) {
            hasMore = false;
          } else {
            from += pageSize;
            
            // 다음 요청 전 잠시 대기 (API 과부하 방지)
            if (hasMore) {
              await new Promise(resolve => setTimeout(resolve, 1000)); // 1s 대기
            }

          }
        } else {
          hasMore = false;
        }

        // 안전장치: 너무 많은 데이터 방지 (최대 20,000건)
        if (allData.length >= 20000) {
          console.warn('Reached maximum data limit (20,000 records)');
          hasMore = false;
        }
      }

      setLoadingProgress(prev => ({ ...prev, status: '데이터 필터링 중...' }));
      
      setAllCrimes(allData);

      // 반경 내 데이터 필터링
      const filteredCrimes = allData.filter(crime => {
        const distance = calculateDistance(
          center.latitude, center.longitude,
          crime.latitude, crime.longitude
        );
        return distance <= center.radiusKm;
      });

      setCrimesInRadius(filteredCrimes);
      console.log(`Fetched ${allData.length} crimes in bounding box, ${filteredCrimes.length} within ${center.radiusKm}km radius`)
      
      setLoadingProgress({
        currentCount: allData.length,
        isEstimating: false,
        estimatedTotal: allData.length,
        currentPage: Math.floor((allData.length - 1) / pageSize) + 1,
        status: '완료'
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch crimes')
    } finally {
      setLoading(false)
    }
  }

  return { allCrimes, crimesInRadius, loading, error, loadingProgress, fetchCrimes }
}

// 두 점 사이의 거리 계산 (Haversine formula)
function calculateDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371; // 지구 반지름 (km)
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = 
    Math.sin(dLat/2) * Math.sin(dLat/2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * 
    Math.sin(dLon/2) * Math.sin(dLon/2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  return R * c;
}