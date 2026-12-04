import { NextResponse } from 'next/server';
import { requireActiveSession } from '@/lib/supabase/server';
import { checkRateLimit, createRateLimitResponse, getClientIp, RATE_LIMIT_RULES } from '@/lib/rateLimit';

export async function POST(request: Request) {
  try {
    const active = await requireActiveSession(request);
    if (!active) {
      return NextResponse.json({ error: 'Please sign in again to submit your test.' }, { status: 401 });
    }
    const { user, supabase } = active;

    const ip = getClientIp(request);
    const rateRes = await checkRateLimit(
      `submit_test_${user.id}_${ip}`,
      RATE_LIMIT_RULES.MOCK_SUBMIT.limit,
      RATE_LIMIT_RULES.MOCK_SUBMIT.windowSeconds
    );
    if (!rateRes.allowed) {
      return createRateLimitResponse(rateRes);
    }

    const body = await request.json();
    const { testId, answers = {}, timeTakenSeconds = 0 } = body;

    if (!testId) {
      return NextResponse.json({ error: 'Missing testId parameter.' }, { status: 400 });
    }

    // Call authoritative Postgres RPC (enforces enrollment, attempts_allowed, window, and grading)
    const { data, error } = await supabase.rpc('submit_mock_attempt', {
      p_test_id: testId,
      p_answers: answers,
      p_time_taken_seconds: timeTakenSeconds,
    });

    if (error || !data) {
      const msg = error?.message || 'Failed to submit test.';
      const isAuthzOrPolicy =
        /not enrolled|enrollment|attempt|limit|window|closed|draft|not published|forbidden/i.test(msg);
      return NextResponse.json(
        { error: msg },
        { status: isAuthzOrPolicy ? 403 : 400 }
      );
    }

    return NextResponse.json({
      success: true,
      ...data,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to submit test';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
