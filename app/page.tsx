import { createClient } from '@/utils/supabase/server'
import { cookies } from 'next/headers'
import RiskReplayMap from './components/RiskReplayMap';

export default async function Page() {
  const cookieStore = await cookies()
  const supabase = createClient(cookieStore)

  return (
    <main className="w-full h-screen">
      <RiskReplayMap />
    </main>
  );
}
