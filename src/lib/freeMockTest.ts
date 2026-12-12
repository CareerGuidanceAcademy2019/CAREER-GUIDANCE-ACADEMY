export const FREE_MOCK_BATCH_NAME = 'Free Mock Test';

/**
 * Identifies whether a mock test is an open-to-all Free Mock Test
 * (no course/series enrollment required; results are reviewed immediately and never saved to DB).
 */
export function isFreeMockTest(test: {
  batchName?: string | null;
  batch_name?: string | null;
  courseId?: string | null;
  course_id?: string | null;
  seriesId?: string | null;
  series_id?: string | null;
} | null | undefined): boolean {
  if (!test) return false;
  const batch = String(test.batchName ?? test.batch_name ?? '').trim().toLowerCase();
  if (batch === FREE_MOCK_BATCH_NAME.toLowerCase()) return true;
  const hasCourse = Boolean(test.courseId || test.course_id);
  const hasSeries = Boolean(test.seriesId || test.series_id);
  return !hasCourse && !hasSeries;
}
