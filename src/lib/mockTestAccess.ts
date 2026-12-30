import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';

export const SERIES_TO_COURSES_MAP: Record<string, string[]> = {
  'series-ttet-paper1': ['crs-tet-1-online', 'crs-tet-1-offline', 'crs-tet-1', 'series-ttet-paper1'],
  'series-ttet-paper2-sci': ['crs-tet-2-sci-online', 'crs-tet-2-sci-offline', 'crs-tet-2-sci', 'series-ttet-paper2-sci'],
  'series-ttet-paper2-soc': [
    'crs-tet-2-sst-online',
    'crs-tet-2-sst-offline',
    'crs-tet-2-arts-online',
    'crs-tet-2-arts-offline',
    'crs-tet-2-arts',
    'crs-tet-2-soc',
    'crs-tet-2-sst',
    'series-ttet-paper2-soc',
  ],
  'series-stgt-soc': ['crs-stgt-sst-online', 'crs-stgt-sst-offline', 'crs-stgt-sst', 'series-stgt-soc'],
  'series-stgt-pure-sci': ['crs-stgt-pure-sci-online', 'crs-stgt-pure-sci-offline', 'crs-stgt-pure-sci', 'series-stgt-pure-sci'],
  'series-stgt-bio-sci': ['crs-stgt-bio-sci-online', 'crs-stgt-bio-sci-offline', 'crs-stgt-bio-sci', 'series-stgt-bio-sci'],
  'series-tpsc-combined': [
    'crs-tpsc-combined-online',
    'crs-tpsc-combined-offline',
    'crs-tpsc-combined',
    'crs-jrbt-online',
    'crs-jrbt-offline',
    'crs-jrbt',
    'series-tpsc-combined',
  ],
  'series-tcs-tps': ['crs-tcs-tps-online', 'crs-tcs-tps-offline', 'crs-tcs-tps', 'series-tcs-tps'],
  'series-banking-ssc': ['crs-banking-online', 'crs-banking-offline', 'crs-banking', 'series-banking-ssc'],
  'series-school-foundation': ['crs-school-7', 'crs-school-8', 'crs-school-9', 'crs-school-10', 'series-school-foundation'],
};

export function isAdminRole(role?: string | null): boolean {
  const normalized = String(role || '').toLowerCase();
  return normalized === 'admin';
}

export function isAdminOrFacultyRole(role?: string | null): boolean {
  const normalized = String(role || '').toLowerCase();
  return normalized === 'admin' || normalized === 'faculty';
}

export function isTestPublished(status?: string | null): boolean {
  return ['published', 'launched', 'ready'].includes(String(status || '').toLowerCase());
}

export function checkTestWindow(
  test: { window_start?: string | null; window_end?: string | null; windowStart?: string | null; windowEnd?: string | null },
  graceEndMinutes = 0
): { open: boolean; reason?: string } {
  const nowMs = Date.now();
  const rawStart = test.window_start ?? test.windowStart ?? null;
  const rawEnd = test.window_end ?? test.windowEnd ?? null;

  if (rawStart) {
    const startMs = Date.parse(rawStart);
    if (!Number.isNaN(startMs) && nowMs < startMs) {
      return { open: false, reason: 'Access denied: Test window has not started yet.' };
    }
  }

  if (rawEnd) {
    const endMs = Date.parse(rawEnd);
    const graceMs = Math.max(0, graceEndMinutes) * 60 * 1000;
    if (!Number.isNaN(endMs) && nowMs > endMs + graceMs) {
      return { open: false, reason: 'Access denied: Test window has expired.' };
    }
  }

  return { open: true };
}

/**
 * Authoritatively verifies whether a student is enrolled in a mock test
 * via active series enrollment, mapped course enrollment, verified payment,
 * course bundle, or explicitly free series.
 */
export async function verifyStudentTestEnrollment(
  admin: SupabaseClient,
  studentId: string,
  test: { id: string; series_id?: string | null; course_id?: string | null; seriesId?: string | null; courseId?: string | null }
): Promise<boolean> {
  const seriesId = test.series_id ?? test.seriesId ?? null;
  const courseId = test.course_id ?? test.courseId ?? null;

  // Unassigned standalone test with neither series nor course
  if (!seriesId && !courseId) {
    return true;
  }

  // Check if series is explicitly free (price <= 0)
  if (seriesId) {
    const { data: seriesRow } = await admin
      .from('mock_series')
      .select('price')
      .eq('id', seriesId)
      .maybeSingle();
    if (seriesRow && seriesRow.price !== null && Number(seriesRow.price) <= 0) {
      return true;
    }
  }

  const targetSeriesKey = String(seriesId || courseId || '');
  const allowedKeys = new Set<string>(
    (SERIES_TO_COURSES_MAP[targetSeriesKey] || [seriesId, courseId].filter(Boolean)).map((k) =>
      String(k).toLowerCase()
    )
  );
  if (seriesId) allowedKeys.add(String(seriesId).toLowerCase());
  if (courseId) allowedKeys.add(String(courseId).toLowerCase());
  allowedKeys.add(String(test.id).toLowerCase());

  const nowMs = Date.now();
  const [{ data: seriesEnrs }, { data: courseEnrs }, { data: verifiedPayments }] = await Promise.all([
    admin.from('series_enrollments').select('series_id, access_valid_until').eq('student_id', studentId),
    admin.from('enrollments').select('course_id, access_valid_until').eq('student_id', studentId),
    admin
      .from('fee_payments')
      .select('item_id, course_id, status')
      .eq('student_id', studentId)
      .in('status', ['Verified', 'Paid', 'Approved']),
  ]);

  const activeCourseIds = new Set<string>();
  const expiredKeys = new Set<string>();

  for (const se of seriesEnrs || []) {
    if (se.series_id) {
      if (!se.access_valid_until || new Date(se.access_valid_until).getTime() >= nowMs) {
        if (allowedKeys.has(se.series_id.toLowerCase())) {
          return true;
        }
      } else {
        expiredKeys.add(se.series_id.toLowerCase());
      }
    }
  }

  for (const ce of courseEnrs || []) {
    if (ce.course_id) {
      if (!ce.access_valid_until || new Date(ce.access_valid_until).getTime() >= nowMs) {
        activeCourseIds.add(ce.course_id);
        if (allowedKeys.has(ce.course_id.toLowerCase())) {
          return true;
        }
      } else {
        expiredKeys.add(ce.course_id.toLowerCase());
      }
    }
  }

  for (const vp of verifiedPayments || []) {
    const itemKey = (vp.item_id || '').toLowerCase();
    const courseKey = (vp.course_id || '').toLowerCase();
    if (vp.course_id && !expiredKeys.has(courseKey)) activeCourseIds.add(vp.course_id);
    if (vp.item_id && !expiredKeys.has(itemKey)) activeCourseIds.add(vp.item_id);
    if (
      (itemKey && !expiredKeys.has(itemKey) && allowedKeys.has(itemKey)) ||
      (courseKey && !expiredKeys.has(courseKey) && allowedKeys.has(courseKey))
    ) {
      return true;
    }
  }

  if (activeCourseIds.size > 0) {
    const { data: bundledCourses } = await admin
      .from('courses')
      .select('id, bundled_test_ids')
      .in('id', Array.from(activeCourseIds));
    for (const bc of bundledCourses || []) {
      const bTests: string[] = Array.isArray(bc.bundled_test_ids) ? bc.bundled_test_ids : [];
      if (
        bTests.includes(test.id) ||
        (seriesId && bTests.includes(seriesId)) ||
        bTests.some((s) => allowedKeys.has(String(s).toLowerCase()))
      ) {
        return true;
      }
    }
  }

  return false;
}
