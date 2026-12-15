import { NextResponse } from 'next/server';
import { createAdminSupabase, requireActiveSession } from '@/lib/supabase/server';
import { checkRateLimit, createRateLimitResponse, getClientIp, RATE_LIMIT_RULES } from '@/lib/rateLimit';
import { isAdminRole, isTestPublished } from '@/lib/mockTestAccess';
import { isFreeMockTest } from '@/lib/freeMockTest';

/**
 * POST /api/mock-tests/free-evaluate
 *
 * Immediately evaluates a Free Mock Test in memory on the server WITHOUT saving
 * any attempt or result to the database. Returns summary counts and the
 * question-by-question right/wrong/skipped review list.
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

    // Fetch authoritative questions, answer keys, explanations, and passage groups (read-only, 0 DB writes)
    const [{ data: dbRows }, { data: dbGroups }] = await Promise.all([
      admin
        .from('mock_questions')
        .select(
          'id, position, question_text, question_text_bn, options, options_bn, group_id, image_path, image_alt, image_width, image_height, mock_question_keys(correct_option, explanation, explanation_bn, explanation_image_path)'
        )
        .eq('test_id', testId)
        .order('position', { ascending: true }),
      admin
        .from('mock_question_groups')
        .select('id, passage_text, image_path, image_alt')
        .eq('test_id', testId)
        .order('position', { ascending: true }),
    ]);

    const groupMap = new Map<string, { passageText: string; imagePath: string | null; imageAlt: string | null }>();
    for (const g of dbGroups || []) {
      groupMap.set(g.id, {
        passageText: g.passage_text || '',
        imagePath: g.image_path || null,
        imageAlt: g.image_alt || null,
      });
    }

    const jsonQs: any[] = Array.isArray(testRecord.questions) ? testRecord.questions : [];
    const reviewQuestions: Array<{
      id: string;
      position: number;
      question: string;
      questionBn?: string;
      options: any[];
      optionsBn?: any[];
      imagePath: string | null;
      imageAlt: string | null;
      imageWidth: number | null;
      imageHeight: number | null;
      passageText: string | null;
      passageTitle: string | null;
      passageImagePath: string | null;
      studentChoice: number | null;
      correctOptionIndex: number;
      status: 'correct' | 'wrong' | 'skipped';
      explanation: string | null;
      explanationBn: string | null;
      explanationImagePath: string | null;
    }> = [];

    let totalQuestions = 0;
    let correctCount = 0;
    let incorrectCount = 0;
    let unattemptedCount = 0;

    if (dbRows && dbRows.length > 0) {
      totalQuestions = dbRows.length;
      for (let i = 0; i < dbRows.length; i++) {
        const q: any = dbRows[i];
        const fallbackJson = jsonQs.find((jq) => jq?.id === q.id) || jsonQs[i] || {};
        const keyRel = Array.isArray(q.mock_question_keys) ? q.mock_question_keys[0] : q.mock_question_keys;
        const correctOpt = Number(keyRel?.correct_option ?? fallbackJson?.correctOptionIndex ?? 0);
        const chosen = answers[q.id];
        const studentChoice = typeof chosen === 'number' && !Number.isNaN(chosen) ? chosen : null;

        let status: 'correct' | 'wrong' | 'skipped';
        if (studentChoice === null) {
          unattemptedCount++;
          status = 'skipped';
        } else if (studentChoice === correctOpt) {
          correctCount++;
          status = 'correct';
        } else {
          incorrectCount++;
          status = 'wrong';
        }

        const grp = q.group_id ? groupMap.get(q.group_id) : null;
        reviewQuestions.push({
          id: q.id,
          position: q.position ?? i + 1,
          question: q.question_text || fallbackJson?.question || fallbackJson?.questionText || '',
          questionBn: q.question_text_bn || fallbackJson?.questionBn || fallbackJson?.questionTextBn || undefined,
          options: q.options || fallbackJson?.options || [],
          optionsBn: q.options_bn || fallbackJson?.optionsBn || undefined,
          imagePath: q.image_path || fallbackJson?.imagePath || null,
          imageAlt: q.image_alt || fallbackJson?.imageAlt || null,
          imageWidth: q.image_width || fallbackJson?.imageWidth || null,
          imageHeight: q.image_height || fallbackJson?.imageHeight || null,
          passageText: grp?.passageText || fallbackJson?.passageText || null,
          passageTitle: grp?.imageAlt || fallbackJson?.passageTitle || null,
          passageImagePath: grp?.imagePath || fallbackJson?.passageImagePath || null,
          studentChoice,
          correctOptionIndex: correctOpt,
          status,
          explanation: keyRel?.explanation || fallbackJson?.explanation || null,
          explanationBn: keyRel?.explanation_bn || fallbackJson?.explanationBn || null,
          explanationImagePath: keyRel?.explanation_image_path || fallbackJson?.explanationImagePath || null,
        });
      }
    } else if (jsonQs.length > 0) {
      totalQuestions = jsonQs.length;
      for (let i = 0; i < jsonQs.length; i++) {
        const q = jsonQs[i];
        const qId = q?.id || `q-${i + 1}`;
        const correctOpt = Number(q?.correctOptionIndex ?? q?.correctOption ?? 0);
        const chosen = answers[qId];
        const studentChoice = typeof chosen === 'number' && !Number.isNaN(chosen) ? chosen : null;

        let status: 'correct' | 'wrong' | 'skipped';
        if (studentChoice === null) {
          unattemptedCount++;
          status = 'skipped';
        } else if (studentChoice === correctOpt) {
          correctCount++;
          status = 'correct';
        } else {
          incorrectCount++;
          status = 'wrong';
        }

        reviewQuestions.push({
          id: qId,
          position: i + 1,
          question: q?.question || q?.questionText || '',
          questionBn: q?.questionBn || q?.questionTextBn || undefined,
          options: q?.options || [],
          optionsBn: q?.optionsBn || undefined,
          imagePath: q?.imagePath || q?.image_path || null,
          imageAlt: q?.imageAlt || q?.image_alt || null,
          imageWidth: q?.imageWidth || q?.image_width || null,
          imageHeight: q?.imageHeight || q?.image_height || null,
          passageText: q?.passageText || null,
          passageTitle: q?.passageTitle || null,
          passageImagePath: q?.passageImagePath || null,
          studentChoice,
          correctOptionIndex: correctOpt,
          status,
          explanation: q?.explanation || null,
          explanationBn: q?.explanationBn || null,
          explanationImagePath: q?.explanationImagePath || null,
        });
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
        reviewQuestions,
      },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to evaluate free mock test';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
