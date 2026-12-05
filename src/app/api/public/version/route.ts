import { NextResponse } from 'next/server';
import { createAdminSupabase } from '@/lib/supabase/server';

/**
 * Ultra-lightweight Edge-cached catalog version stamp (~80 bytes).
 * Lets client IndexedDB caches detect newly launched mock tests, series,
 * or announcements within ~30–60s without re-fetching the full catalog.
 */
export async function GET() {
  try {
    const sb = createAdminSupabase();

    const [testRes, seriesRes, annRes] = await Promise.all([
      sb
        .from('mock_tests')
        .select('id, scheduled_date')
        .in('status', ['Published', 'published', 'launched', 'ready'])
        .order('scheduled_date', { ascending: false })
        .order('id', { ascending: false })
        .limit(1)
        .maybeSingle(),
      sb
        .from('mock_series')
        .select('created_at')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      sb
        .from('announcements')
        .select('date')
        .order('date', { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

    const latestTest = testRes.data ? `${testRes.data.id}:${testRes.data.scheduled_date || ''}` : '';
    const latestSeries = seriesRes.data?.created_at || '';
    const latestAnn = annRes.data?.date || '';
    const v = `${latestTest}|${latestSeries}|${latestAnn}`;

    return NextResponse.json(
      { v },
      {
        status: 200,
        headers: {
          'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=60',
        },
      }
    );
  } catch {
    return NextResponse.json(
      { v: '' },
      {
        status: 200,
        headers: {
          'Cache-Control': 'public, s-maxage=15, stale-while-revalidate=30',
        },
      }
    );
  }
}
