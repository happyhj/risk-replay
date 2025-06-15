// lib/supabase.ts
import { createClient } from '@supabase/supabase-js'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
console.log('[Supabase URL]', supabaseUrl)
console.log('[Supabase Key]', supabaseAnonKey.slice(0, 10) + '...')  // 전체 노출 방지
export const supabase = createClient(supabaseUrl, supabaseAnonKey)

// 타입 정의
export interface Crime {
  id: string  // 주의: 현재 데이터베이스에서 id는 항상 null로 반환됨
  risk_category: string
  offense_category: string
  offense_subcategory?: string
  offense_datetime: string
  latitude: number
  longitude: number
  risk_score: number
  block_address?: string
  city: string
  neighborhood?: string
  borough?: string
}