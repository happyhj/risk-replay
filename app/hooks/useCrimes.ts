// hooks/useCrimes.ts
import { useState } from 'react'
import { supabase } from '../lib/supabase'
import type { Crime } from '../lib/supabase'

export const useCrimes = () => {
  const [crimes, setCrimes] = useState<Crime[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const fetchCrimes = async (city: string, center: {
    latitude: number,
    longitude: number,
    radiusKm: number
  }) => {
    setLoading(true)
    setError(null) // 에러 상태 리셋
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

      const query = supabase
        .from('crimes')
        .select('*')
        .eq('city', city)
        .gte('latitude', bounds.minLat)
        .lte('latitude', bounds.maxLat)
        .gte('longitude', bounds.minLng)
        .lte('longitude', bounds.maxLng)
        // 날짜 필터링 추가 (2025-04-01 ~ 2025-04-02)
        // .gte('offense_datetime', '2025-04-01T00:00:00')
        // .lt('offense_datetime', '2025-04-01T12:00:00')
        .limit(1000)
      
      console.log(`Fetching crimes for city: ${city}, center:`, center, 'bounds:', bounds)

      const { data, error } = await query

      if (error) throw error
      
      // 서버에서 가져온 데이터를 실제 거리로 필터링
      const filteredCrimes = data?.filter(crime => {
        const distance = calculateDistance(
          center.latitude, center.longitude,
          crime.latitude, crime.longitude
        );
        return distance <= center.radiusKm;
      }) || [];

      setCrimes(filteredCrimes)
      console.log(`Fetched ${filteredCrimes.length} crimes within ${center.radiusKm}km`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch crimes')
    } finally {
      setLoading(false)
    }
  }

  return { crimes, loading, error, fetchCrimes }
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