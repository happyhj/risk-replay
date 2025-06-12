// hooks/useCrimes.ts
import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'
import type { Crime } from '../lib/supabase'

export const useCrimes = (city: string, bounds?: {
  minLat: number, maxLat: number, 
  minLng: number, maxLng: number
}) => {
  const [crimes, setCrimes] = useState<Crime[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const fetchCrimes = async () => {
      setLoading(true)
      try {
        let query = supabase
          .from('crimes')
          .select('*')
          // .select('id')
          // .eq('city', city)
          // .order('offense_datetime', { ascending: false })
          .limit(1000)
        console.log(`Fetching crimes for city: ${city}`)
        // 지역 범위 필터링 (옵션)
        if (bounds) {
          query = query
            .gte('latitude', bounds.minLat)
            .lte('latitude', bounds.maxLat)
            .gte('longitude', bounds.minLng)
            .lte('longitude', bounds.maxLng)
        }

        const { data, error } = await query
        console.log(`Fetched crimes for city: ${city}`, data)

        if (error) throw error
        setCrimes(data || [])
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to fetch crimes')
      } finally {
        setLoading(false)
      }
    }

    fetchCrimes()
  }, [city, bounds])

  return { crimes, loading, error }
}