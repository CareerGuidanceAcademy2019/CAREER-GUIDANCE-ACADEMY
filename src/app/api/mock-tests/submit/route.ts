import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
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
      return NextResponse.json({ error: 'Please sign in again to submit your test.' }, { status: 401 });
    }
    const { user, role, supabase: cookieSupabase } = active;

    const ip = getClientIp(request);
    const rateRes = await checkRateLimit(
      `submit_test_${user.id}_${ip}`,
      RATE_LIMIT_RULES.MOCK_SUBMIT.limit,
      RATE_LIMIT_RULES.MOCK_SUBMIT.windowSeconds
    );
    if (!rateRes.allowed) {
      return createRateLimitResponse(rateRes);
    }

    const body = await request.json().catch(() => null);
    if (!body || !body.testId) {
      return NextResponse.json({ error: 'Missing testId parameter.' }, { status: 400 });
    }
    const { testId, answers = {}, timeTakenSeconds = 0 } = body;

    // Defense-in-depth API gate: enforce published status, exam window, enrollment, and attempt limits
    const admin = createAdminSupabase();
    const isAdmin = isAdminRole(role);

    const { data: testRecord } = await admin
      .from('mock_tests')
      .select('id, series_id, course_id, batch_name, status, window_start, window_end, attempts_allowed')
      .eq('id', testId)
      .maybeSingle();

    if (!testRecord) {
      return NextResponse.json({ error: 'Test not found.' }, { status: 404 });
    }

    if (!isAdmin) {
      if (isFreeMockTest(testRecord)) {
        return NextResponse.json(
          { error: 'Free mock tests must be evaluated via the Free Mock Tests portal and are not saved to the database.' },
          { status: 403 }
        );
      }
      if (!isTestPublished(testRecord.status)) {
        return NextResponse.json({ error: 'Access denied: Test is not published.' }, { status: 403 });
      }
      const win = checkTestWindow(testRecord, 5);
      if (!win.open) {
        return NextResponse.json({ error: win.reason || 'Test window has closed.' }, { status: 403 });
      }
      const enrolled = await verifyStudentTestEnrollment(admin, user.id, testRecord);
      if (!enrolled) {
        return NextResponse.json(
          { error: 'Access forbidden: You are not enrolled in this mock test.' },
          { status: 403 }
        );
      }
      const maxAllowed = Math.max(1, Number(testRecord.attempts_allowed || 1));
      const { count: submittedCount } = await admin
        .from('mock_attempts')
        .select('id', { count: 'exact', head: true })
        .eq('test_id', testId)
        .eq('student_id', user.id)
        .not('submitted_at', 'is', null);

      if ((submittedCount || 0) >= maxAllowed) {
        return NextResponse.json(
          { error: `Maximum attempts reached (${maxAllowed} allowed).` },
          { status: 403 }
        );
      }
    }

    // Use Bearer-authenticated client if caller authenticated via Authorization header
    let rpcClient = cookieSupabase;
    const authHeader = request.headers.get('authorization') || request.headers.get('Authorization');
    if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
      const token = authHeader.slice(7).trim();
      const anonKey =
        process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      if (token && process.env.NEXT_PUBLIC_SUPABASE_URL && anonKey) {
        rpcClient = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, anonKey, {
          global: { headers: { Authorization: `Bearer ${token}` } },
          auth: { autoRefreshToken: false, persistSession: false },
        });
      }
    }

    // Call authoritative Postgres RPC (enforces grading, single-session, and attempt synchronization)
    const { data, error } = await rpcClient.rpc('submit_mock_attempt', {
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
