// hooks/useCrimes.ts
import { useState } from 'react'
import { supabase } from '../lib/supabase'
import type { Crime } from '../lib/supabase'

export const useCrimes = () => {
  const [crimes, setCrimes] = useState<Crime[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const fetchCrimes = async (city: string, bounds: {
    minLat: number, maxLat: number, 
    minLng: number, maxLng: number
  }) => {
    setLoading(true)
    setError(null) // 에러 상태 리셋
    try {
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
        .limit(100)
      
      console.log(`Fetching crimes for city: ${city}, viewport:`, bounds)

      const { data, error } = await query

      if (error) throw error
      setCrimes(data || [])
      console.log(`Fetched ${data?.length || 0} crimes`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch crimes')
    } finally {
      setLoading(false)
    }
  }

  return { crimes, loading, error, fetchCrimes }
}