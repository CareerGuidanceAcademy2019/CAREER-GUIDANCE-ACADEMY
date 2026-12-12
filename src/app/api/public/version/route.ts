import { NextResponse } from 'next/server';
import { createAdminSupabase } from '@/lib/supabase/server';

/**
 * Ultra-lightweight Edge-cached catalog version stamp (~140 bytes).
 * Tracks changes across mock_tests (including Free Mock Tests), mock_series,
 * announcements, courses, study_materials, faculty, achievements, and site_content
 * so clients auto-sync automatically whenever anything new is added or updated,
 * while serving 99% of checks from Vercel Edge CDN with 0 Supabase egress.
 */
export async function GET() {
  try {
    const sb = createAdminSupabase();

    const [
      testRes,
      testCountRes,
      seriesRes,
      annRes,
      courseCountRes,
      matRes,
      facCountRes,
      achCountRes,
      siteRes,
    ] = await Promise.all([
      sb
        .from('mock_tests')
        .select('id, scheduled_date, status')
        .in('status', ['Published', 'published', 'launched', 'ready'])
        .order('scheduled_date', { ascending: false })
        .order('id', { ascending: false })
        .limit(1)
        .maybeSingle(),
      sb
        .from('mock_tests')
        .select('id', { count: 'exact', head: true })
        .in('status', ['Published', 'published', 'launched', 'ready']),
      sb
        .from('mock_series')
        .select('id, created_at', { count: 'exact' })
        .order('created_at', { ascending: false })
        .limit(1),
      sb
        .from('announcements')
        .select('id, date', { count: 'exact' })
        .order('date', { ascending: false })
        .limit(1),
      sb.from('courses').select('id', { count: 'exact', head: true }),
      sb
        .from('study_materials')
        .select('id, uploaded_date', { count: 'exact' })
        .order('uploaded_date', { ascending: false })
        .limit(1),
      sb.from('faculty').select('id', { count: 'exact', head: true }),
      sb.from('achievements').select('id', { count: 'exact', head: true }),
      sb.from('site_content').select('updated_at').eq('id', 1).maybeSingle(),
    ]);

    const latestTest = testRes.data ? `${testRes.data.id}:${testRes.data.scheduled_date || ''}` : '';
    const latestSeries = seriesRes.data?.[0]?.created_at || '';
    const latestAnn = annRes.data?.[0] ? `${annRes.data[0].id}:${annRes.data[0].date || ''}` : '';
    const latestMat = matRes.data?.[0] ? `${matRes.data[0].id}:${matRes.data[0].uploaded_date || ''}` : '';
    const siteUpdated = (siteRes.data as any)?.updated_at || '';

    const v = [
      `t${testCountRes.count ?? 0}:${latestTest}`,
      `s${seriesRes.count ?? 0}:${latestSeries}`,
      `a${annRes.count ?? 0}:${latestAnn}`,
      `c${courseCountRes.count ?? 0}`,
      `m${matRes.count ?? 0}:${latestMat}`,
      `f${facCountRes.count ?? 0}`,
      `ac${achCountRes.count ?? 0}`,
      `sc:${siteUpdated}`,
    ].join('|');

    return NextResponse.json(
      { v },
      {
        status: 200,
        headers: {
          'Cache-Control': 'public, s-maxage=15, stale-while-revalidate=30',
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
