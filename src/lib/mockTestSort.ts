/**
 * Shared newest-first sorting helpers for Mock Test Series and Mock Tests.
 * Ensures newly launched series and tests always appear at the top for students
 * across Public (/mock-tests) and Student (/student/tests) views.
 */

function parseTimestamp(value?: string | null): number {
  if (!value) return 0;
  const trimmed = String(value).trim();
  if (!trimmed) return 0;
  // Handle YYYY-MM-DD cleanly as UTC midnight so date comparisons are deterministic
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const ms = Date.parse(`${trimmed}T00:00:00Z`);
    return Number.isNaN(ms) ? 0 : ms;
  }
  const ms = Date.parse(trimmed);
  return Number.isNaN(ms) ? 0 : ms;
}

function extractNumericSuffix(id?: string): number {
  if (!id) return 0;
  const match = String(id).match(/(\d{6,})(?:-\d+)?$/);
  if (!match) return 0;
  const num = Number(match[1]);
  return Number.isFinite(num) ? num : 0;
}

export interface SortableMockSeries {
  id: string;
  createdAt?: string | null;
  startsOn?: string | null;
}

/**
 * Sort Mock Test Series strictly newest-first by launch/creation date.
 * Newly launched series appear at the very top, ahead of older series.
 */
export function sortMockSeriesNewestFirst<T extends SortableMockSeries>(seriesList: T[]): T[] {
  return [...seriesList].sort((a, b) => {
    const aCreated = parseTimestamp(a.createdAt);
    const bCreated = parseTimestamp(b.createdAt);
    if (aCreated !== bCreated) return bCreated - aCreated;

    const aStarts = parseTimestamp(a.startsOn);
    const bStarts = parseTimestamp(b.startsOn);
    if (aStarts !== bStarts) return bStarts - aStarts;

    const aIdTs = extractNumericSuffix(a.id);
    const bIdTs = extractNumericSuffix(b.id);
    if (aIdTs !== bIdTs) return bIdTs - aIdTs;

    return 0;
  });
}

export interface SortableMockTest {
  id: string;
  scheduledDate?: string | null;
  windowStart?: string | null;
  createdAt?: string | null;
  testNo?: number;
}

/**
 * Sort individual Mock Tests strictly newest-first by scheduled launch date,
 * breaking ties by windowStart, createdAt, ID timestamp, and testNo.
 */
export function sortMockTestsNewestFirst<T extends SortableMockTest>(tests: T[]): T[] {
  return [...tests].sort((a, b) => {
    const aLaunch = parseTimestamp(a.scheduledDate) || parseTimestamp(a.windowStart);
    const bLaunch = parseTimestamp(b.scheduledDate) || parseTimestamp(b.windowStart);
    if (aLaunch !== bLaunch) return bLaunch - aLaunch;

    const aCreated = parseTimestamp(a.createdAt);
    const bCreated = parseTimestamp(b.createdAt);
    if (aCreated !== bCreated) return bCreated - aCreated;

    const aIdTs = extractNumericSuffix(a.id);
    const bIdTs = extractNumericSuffix(b.id);
    if (aIdTs !== bIdTs) return bIdTs - aIdTs;

    const aNo = Number(a.testNo || 0);
    const bNo = Number(b.testNo || 0);
    if (aNo !== bNo) return bNo - aNo;

    return 0;
  });
}
