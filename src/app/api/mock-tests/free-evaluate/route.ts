import { NextResponse } from 'next/server';
import { createAdminSupabase, requireActiveSession } from '@/lib/supabase/server';
import { checkRateLimit, createRateLimitResponse, getClientIp, RATE_LIMIT_RULES } from '@/lib/rateLimit';
import { isAdminRole, isTestPublished } from '@/lib/mockTestAccess';
import { isFreeMockTest } from '@/lib/freeMockTest';

/**
 * POST /api/mock-tests/free-evaluate
 *
 * Immediately evaluates a Free Mock Test in memory on the server WITHOUT saving
 * any attempt or result to the database. Returns ONLY summary counts:
 * totalQuestions, attemptedCount, correctCount, incorrectCount, unattemptedCount.
 */
export async function POST(request: Request) {
  try {
    const active = await requireActiveSession(request);
    if (!active) {
      return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
    }
    const { user, role } = active;

    const ip = getClientIp(request);
    const rateRes = await checkRateLimit(
      `free_mock_eval_${user.id}_${ip}`,
      RATE_LIMIT_RULES.MOCK_SUBMIT.limit,
      RATE_LIMIT_RULES.MOCK_SUBMIT.windowSeconds
    );
    if (!rateRes.allowed) {
      return createRateLimitResponse(rateRes);
    }

    const body = await request.json().catch(() => null);
    const testId = body?.testId;
    const answers: Record<string, unknown> =
      body?.answers && typeof body.answers === 'object' && !Array.isArray(body.answers)
        ? body.answers
        : {};

    if (!testId || typeof testId !== 'string') {
      return NextResponse.json({ error: 'Missing testId parameter.' }, { status: 400 });
    }

    const admin = createAdminSupabase();
    const isAdmin = isAdminRole(role);

    const { data: testRecord, error: testErr } = await admin
      .from('mock_tests')
      .select('id, title, status, batch_name, course_id, series_id, questions')
      .eq('id', testId)
      .maybeSingle();

    if (testErr || !testRecord) {
      return NextResponse.json({ error: 'Free mock test not found.' }, { status: 404 });
    }

    if (!isFreeMockTest(testRecord)) {
      return NextResponse.json({ error: 'Invalid free mock test.' }, { status: 403 });
    }

    if (!isAdmin && !isTestPublished(testRecord.status)) {
      return NextResponse.json({ error: 'This free mock test is not published.' }, { status: 403 });
    }

    // Grade against mock_question_keys if present, otherwise against mock_tests.questions JSONB
    const { data: dbKeys } = await admin
      .from('mock_questions')
      .select('id, position, mock_question_keys(correct_option)')
      .eq('test_id', testId)
      .order('position', { ascending: true });

    let totalQuestions = 0;
    let correctCount = 0;
    let incorrectCount = 0;
    let unattemptedCount = 0;

    if (dbKeys && dbKeys.length > 0) {
      totalQuestions = dbKeys.length;
      for (const q of dbKeys as any[]) {
        const keyRel = Array.isArray(q.mock_question_keys) ? q.mock_question_keys[0] : q.mock_question_keys;
        const correctOpt = Number(keyRel?.correct_option);
        const chosen = answers[q.id];
        if (chosen === undefined || chosen === null || typeof chosen !== 'number') {
          unattemptedCount++;
        } else if (chosen === correctOpt) {
          correctCount++;
        } else {
          incorrectCount++;
        }
      }
    } else if (Array.isArray(testRecord.questions)) {
      totalQuestions = testRecord.questions.length;
      for (let i = 0; i < testRecord.questions.length; i++) {
        const q = testRecord.questions[i];
        const qId = q?.id || `q-${i + 1}`;
        const correctOpt = Number(q?.correctOptionIndex ?? q?.correctOption ?? 0);
        const chosen = answers[qId];
        if (chosen === undefined || chosen === null || typeof chosen !== 'number') {
          unattemptedCount++;
        } else if (chosen === correctOpt) {
          correctCount++;
        } else {
          incorrectCount++;
        }
      }
    }

    const attemptedCount = correctCount + incorrectCount;

    return NextResponse.json(
      {
        success: true,
        testId: testRecord.id,
        testTitle: testRecord.title,
        totalQuestions,
        attemptedCount,
        correctCount,
        incorrectCount,
        unattemptedCount,
      },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to evaluate free mock test';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
