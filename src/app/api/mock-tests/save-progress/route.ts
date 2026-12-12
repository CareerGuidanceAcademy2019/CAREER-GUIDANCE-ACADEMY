import { NextResponse } from 'next/server';
import { createAdminSupabase, requireActiveSession } from '@/lib/supabase/server';
import { checkRateLimit, createRateLimitResponse, getClientIp, RATE_LIMIT_RULES } from '@/lib/rateLimit';
import {
  checkTestWindow,
  isAdminRole,
  isTestPublished,
  verifyStudentTestEnrollment,
} from '@/lib/mockTestAccess';
import { isFreeMockTest } from '@/lib/freeMockTest';

export async function POST(request: Request) {
  try {
    const active = await requireActiveSession(request);
    if (!active) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }
    const { user, role } = active;

    const ip = getClientIp(request);
    const rateRes = await checkRateLimit(
      `save_progress_${user.id}_${ip}`,
      RATE_LIMIT_RULES.MOCK_SAVE_ANSWER.limit,
      RATE_LIMIT_RULES.MOCK_SAVE_ANSWER.windowSeconds
    );
    if (!rateRes.allowed) {
      return createRateLimitResponse(rateRes);
    }

    const body = await request.json().catch(() => ({}));
    const { testId, answers } = body;

    if (!testId || !answers || typeof answers !== 'object' || Array.isArray(answers)) {
      return NextResponse.json({ error: 'Missing testId or answers payload.' }, { status: 400 });
    }

    const admin = createAdminSupabase();
    const isAdmin = isAdminRole(role);
    const nowIso = new Date().toISOString();

    // Verify test exists, is live, within window (5-min grace), and student is enrolled
    const { data: testRecord } = await admin
      .from('mock_tests')
      .select('id, series_id, course_id, batch_name, status, window_start, window_end')
      .eq('id', testId)
      .maybeSingle();

    if (!testRecord) {
      return NextResponse.json({ error: 'Mock test not found.' }, { status: 404 });
    }

    if (!isAdmin) {
      if (isFreeMockTest(testRecord)) {
        return NextResponse.json(
          { error: 'Free mock tests do not save progress to the database.' },
          { status: 403 }
        );
      }
      if (!isTestPublished(testRecord.status)) {
        return NextResponse.json({ error: 'Access denied: Test is not published.' }, { status: 403 });
      }
      const win = checkTestWindow(testRecord, 5);
      if (!win.open) {
        return NextResponse.json({ error: win.reason || 'Test window closed.' }, { status: 403 });
      }
      const enrolled = await verifyStudentTestEnrollment(admin, user.id, testRecord);
      if (!enrolled) {
        return NextResponse.json({ error: 'Access forbidden: You are not enrolled in this mock test.' }, { status: 403 });
      }
    }

    // Only update an existing in-progress attempt initiated by /api/mock-tests/start
    // (prevents unenrolled/unauthorized attempt row injection)
    const { data: updatedRows, error: updErr } = await admin
      .from('mock_attempts')
      .update({ answers })
      .eq('test_id', testId)
      .eq('student_id', user.id)
      .is('submitted_at', null)
      .select('id');

    if (updErr) {
      return NextResponse.json({ error: updErr.message }, { status: 500 });
    }

    if (updatedRows && updatedRows.length > 0) {
      return NextResponse.json({
        success: true,
        attemptId: updatedRows[0].id,
        savedCount: Object.keys(answers).length,
        savedAt: nowIso,
      });
    }

    return NextResponse.json(
      { error: 'No active in-progress attempt found. Please start the test first.' },
      { status: 409 }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to save progress';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
