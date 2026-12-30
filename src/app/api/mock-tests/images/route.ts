import { NextResponse } from 'next/server';
import { createAdminSupabase, requireActiveSession } from '@/lib/supabase/server';
import { checkRateLimit, createRateLimitResponse, getClientIp, RATE_LIMIT_RULES } from '@/lib/rateLimit';
import { isAdminRole, verifyStudentTestEnrollment } from '@/lib/mockTestAccess';
import { isFreeMockTest } from '@/lib/freeMockTest';

const SIGNED_URL_TTL_SECONDS = 900; // 15 minutes
const TEST_META_CACHE_TTL_MS = 60_000;
const testMetaCache = new Map<string, { data: any; expiresAt: number }>();

async function getMockTestMeta(supabaseAdmin: ReturnType<typeof createAdminSupabase>, testId: string) {
  const now = Date.now();
  const cached = testMetaCache.get(testId);
  if (cached && now < cached.expiresAt) {
    return { data: cached.data, error: null };
  }
  const { data, error } = await supabaseAdmin
    .from('mock_tests')
    .select('id, series_id, course_id, batch_name, status, window_start, window_end, show_solutions')
    .eq('id', testId)
    .maybeSingle();
  if (!error && data) {
    if (testMetaCache.size > 500) {
      for (const [k, v] of testMetaCache.entries()) {
        if (now >= v.expiresAt) testMetaCache.delete(k);
      }
    }
    testMetaCache.set(testId, { data, expiresAt: now + TEST_META_CACHE_TTL_MS });
  }
  return { data, error };
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const path = searchParams.get('path');
  const testId = searchParams.get('testId');
  const type = searchParams.get('type') || 'question'; // 'question' | 'group' | 'option' | 'explanation'

  if (!path || !testId) {
    return NextResponse.json({ error: 'Missing path or testId parameter.' }, { status: 400 });
  }

  // Sanitize path - prevent path traversal
  if (path.includes('..') || path.startsWith('/') || path.startsWith('\\')) {
    return NextResponse.json({ error: 'Invalid path format.' }, { status: 400 });
  }

  // Single auth verification (eliminates double getUser() + per-image is_current_session_active RPC)
  const active = await requireActiveSession(request);
  if (!active) {
    return NextResponse.json({ error: 'Unauthorized. Please log in.' }, { status: 401 });
  }

  const { user: studentUser, role } = active;
  const supabaseAdmin = createAdminSupabase();

  const isAdminUser = isAdminRole(role);

  // 1. Admin has full preview / management access
  if (isAdminUser) {
    const { data: signed, error: signErr } = await supabaseAdmin.storage
      .from('mock-question-images')
      .createSignedUrl(path, SIGNED_URL_TTL_SECONDS);

    if (signErr || !signed?.signedUrl) {
      return NextResponse.json({ error: 'Failed to sign image URL.' }, { status: 404 });
    }

    return NextResponse.json({
      url: signed.signedUrl,
      expiresIn: SIGNED_URL_TTL_SECONDS,
    });
  }

  const ip = getClientIp(request);
  const rateRes = await checkRateLimit(
    `student_img_${studentUser.id}_${ip}`,
    RATE_LIMIT_RULES.GENERAL_API.limit,
    RATE_LIMIT_RULES.GENERAL_API.windowSeconds
  );
  if (!rateRes.allowed) {
    return createRateLimitResponse(rateRes);
  }

  // Gate 1: Fetch lightweight test metadata (cached 60s, excludes heavy `questions` JSONB)
  const { data: test, error: testErr } = await getMockTestMeta(supabaseAdmin, testId);

  if (testErr || !test) {
    return NextResponse.json({ error: 'Mock test not found.' }, { status: 404 });
  }

  // Gate 2: Authoritative enrollment check (no unenrolled attempt fallback)
  const isEnrolled = await verifyStudentTestEnrollment(supabaseAdmin, studentUser.id, test);
  if (!isEnrolled) {
    return NextResponse.json({ error: 'Access forbidden. You are not enrolled in this mock test package.' }, { status: 403 });
  }

  // Gate 3: Test status & window check
  const statusLower = (test.status || '').toLowerCase();
  const isLive = ['published', 'launched', 'ready'].includes(statusLower);
  if (!isLive) {
    return NextResponse.json({ error: 'Access denied: Test is currently in draft and not yet published.' }, { status: 403 });
  }

  const now = new Date();
  const windowStart = test.window_start ? new Date(test.window_start) : null;
  const windowEnd = test.window_end ? new Date(test.window_end) : null;

  if (windowStart && now < windowStart) {
    return NextResponse.json({ error: 'Access denied: Test window has not started yet.' }, { status: 403 });
  }
  if (windowEnd && now > windowEnd) {
    // Allow post-window diagram access if the student has a submitted attempt (e.g., reviewing scorecard/solutions)
    const { data: submittedAttempt } = await supabaseAdmin
      .from('mock_attempts')
      .select('id')
      .eq('test_id', testId)
      .eq('student_id', studentUser.id)
      .not('submitted_at', 'is', null)
      .limit(1)
      .maybeSingle();
    if (!submittedAttempt) {
      return NextResponse.json({ error: 'Access denied: Test window has expired.' }, { status: 403 });
    }
  }

  // Gate 4: Authoritatively detect explanation images (never trust client `type=question` to bypass lock)
  const { data: keyExplanationMatch } = await supabaseAdmin
    .from('mock_question_keys')
    .select('question_id')
    .eq('explanation_image_path', path)
    .limit(1)
    .maybeSingle();

  const isExplanationAsset =
    type === 'explanation' ||
    Boolean(keyExplanationMatch) ||
    /(^|\/|_)explanation/i.test(path);

  if (isExplanationAsset) {
    if (test.show_solutions === 'never') {
      return NextResponse.json({ error: 'Access denied: Solutions are disabled for this test.' }, { status: 403 });
    }

    // Free Mock Tests never write rows to mock_attempts; enforce attempt & window locks on paid tests only
    if (!isFreeMockTest(test)) {
      const { data: attempt } = await supabaseAdmin
        .from('mock_attempts')
        .select('id, started_at, submitted_at')
        .eq('test_id', testId)
        .eq('student_id', studentUser.id)
        .not('submitted_at', 'is', null)
        .order('submitted_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      // Explanation images: served ONLY when test is submitted and solutions are allowed
      if (!attempt || !attempt.submitted_at) {
        return NextResponse.json({ error: 'Access denied: You must submit the exam before viewing explanations.' }, { status: 403 });
      }

      if (test.show_solutions === 'after_window') {
        if (!windowEnd || now < windowEnd) {
          return NextResponse.json({ error: 'Access denied: Solutions are locked until the test window ends.' }, { status: 403 });
        }
      }
    }
  }

  // Gate 5: Confirm image belongs to this exact test (strict path-segment check, not substring match)
  let belongsToTest = false;

  if (path.startsWith(`${testId}/`) || path.includes(`/${testId}/`)) {
    belongsToTest = true;
  }

  if (!belongsToTest) {
    // Check mock_question_groups table
    const { data: groupMatch } = await supabaseAdmin
      .from('mock_question_groups')
      .select('id')
      .eq('test_id', testId)
      .eq('image_path', path)
      .maybeSingle();
    if (groupMatch) belongsToTest = true;
  }

  if (!belongsToTest) {
    // Fallback only for legacy non-prefixed paths: fetch questions JSONB on demand
    const { data: legacyTest } = await supabaseAdmin
      .from('mock_tests')
      .select('questions')
      .eq('id', testId)
      .maybeSingle();

    if (Array.isArray(legacyTest?.questions)) {
      for (const q of legacyTest.questions) {
        if (q && (q.imagePath === path || q.image_path === path || q.passageImagePath === path)) {
          belongsToTest = true;
          break;
        }
        if (Array.isArray(q?.options)) {
          for (const opt of q.options) {
            if (typeof opt === 'object' && opt !== null && (opt.image_path === path || opt.imagePath === path)) {
              belongsToTest = true;
              break;
            }
          }
        }
        if (belongsToTest) break;
      }
    }
  }

  if (!belongsToTest) {
    // Check mock_questions table
    const { data: qMatch } = await supabaseAdmin
      .from('mock_questions')
      .select('id, image_path, options, options_bn')
      .eq('test_id', testId);

    if (qMatch) {
      for (const q of qMatch) {
        if (q.image_path === path) {
          belongsToTest = true;
          break;
        }
        const optLists = [q.options, q.options_bn];
        for (const list of optLists) {
          if (Array.isArray(list)) {
            for (const opt of list) {
              if (typeof opt === 'object' && opt !== null && (opt.image_path === path || opt.imagePath === path)) {
                belongsToTest = true;
                break;
              }
            }
          }
          if (belongsToTest) break;
        }
        if (belongsToTest) break;
      }
    }
  }

  if (!belongsToTest && type === 'explanation') {
    // Check mock_question_keys explanation_image_path
    const { data: keyMatch } = await supabaseAdmin
      .from('mock_question_keys')
      .select('question_id')
      .eq('explanation_image_path', path);

    if (keyMatch && keyMatch.length > 0) {
      const qIds = keyMatch.map((k) => k.question_id);
      const { data: testQ } = await supabaseAdmin
        .from('mock_questions')
        .select('id')
        .eq('test_id', testId)
        .in('id', qIds)
        .maybeSingle();
      if (testQ) belongsToTest = true;
    }
  }

  if (!belongsToTest) {
    return NextResponse.json({ error: 'Access denied: Image does not belong to this test.' }, { status: 403 });
  }

  // All gates passed! Generate 15-minute signed URL (cached client-side to avoid re-fetching when navigating questions)
  const { data: signed, error: signErr } = await supabaseAdmin.storage
    .from('mock-question-images')
    .createSignedUrl(path, SIGNED_URL_TTL_SECONDS);

  if (signErr || !signed?.signedUrl) {
    return NextResponse.json({ error: 'Failed to generate signed URL.' }, { status: 500 });
  }

  return NextResponse.json({
    url: signed.signedUrl,
    expiresIn: SIGNED_URL_TTL_SECONDS,
  });
}
