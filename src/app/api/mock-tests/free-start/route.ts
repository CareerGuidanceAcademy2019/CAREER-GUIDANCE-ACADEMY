import { NextResponse } from 'next/server';
import { createAdminSupabase, requireActiveSession } from '@/lib/supabase/server';
import { checkRateLimit, createRateLimitResponse, getClientIp, RATE_LIMIT_RULES } from '@/lib/rateLimit';
import { isAdminRole, isTestPublished } from '@/lib/mockTestAccess';
import { isFreeMockTest } from '@/lib/freeMockTest';

/**
 * POST /api/mock-tests/free-start
 *
 * Loads a published Free Mock Test for any authenticated user (no enrollment required).
 * - Uses the exact same bilingual question/group/diagram representation as paid mock tests.
 * - Strips all answer keys & explanations before sending to the browser.
 * - Writes ZERO rows to mock_attempts / test_attempts.
 */
export async function POST(request: Request) {
  try {
    const active = await requireActiveSession(request);
    if (!active) {
      return NextResponse.json({ error: 'Please log in or register to attempt free mock tests.' }, { status: 401 });
    }
    const { user, role } = active;

    const ip = getClientIp(request);
    const rateRes = await checkRateLimit(
      `free_mock_start_${user.id}_${ip}`,
      RATE_LIMIT_RULES.MOCK_START.limit,
      RATE_LIMIT_RULES.MOCK_START.windowSeconds
    );
    if (!rateRes.allowed) {
      return createRateLimitResponse(rateRes);
    }

    const body = await request.json().catch(() => null);
    const testId = body?.testId;
    if (!testId || typeof testId !== 'string') {
      return NextResponse.json({ error: 'Missing testId parameter.' }, { status: 400 });
    }

    const admin = createAdminSupabase();
    const isAdmin = isAdminRole(role);

    const { data: testRecord, error: testErr } = await admin
      .from('mock_tests')
      .select('*')
      .eq('id', testId)
      .maybeSingle();

    if (testErr || !testRecord) {
      return NextResponse.json({ error: 'Free mock test not found.' }, { status: 404 });
    }

    if (!isFreeMockTest(testRecord)) {
      return NextResponse.json(
        { error: 'This test is a paid/enrolled mock test. Please access it from the Mock Tests section.' },
        { status: 403 }
      );
    }

    if (!isAdmin && !isTestPublished(testRecord.status)) {
      return NextResponse.json(
        { error: 'This free mock test is not published yet.' },
        { status: 403 }
      );
    }

    const [{ data: dbQuestions }, { data: dbGroups }] = await Promise.all([
      admin.from('mock_questions').select('*').eq('test_id', testId).order('position', { ascending: true }),
      admin.from('mock_question_groups').select('*').eq('test_id', testId).order('position', { ascending: true }),
    ]);

    const groupMap = new Map<string, any>();
    for (const g of dbGroups || []) {
      groupMap.set(g.id, {
        id: g.id,
        testId: g.test_id || testId,
        position: g.position || 1,
        passageText: g.passage_text || g.passageText || '',
        imagePath: g.image_path || g.imagePath || null,
        imageAlt: g.image_alt || g.imageAlt || null,
      });
    }

    const jsonQs = Array.isArray(testRecord.questions) ? testRecord.questions : [];
    for (const jq of jsonQs) {
      if (jq && jq.groupId && jq.passageText && !groupMap.has(jq.groupId)) {
        groupMap.set(jq.groupId, {
          id: jq.groupId,
          testId,
          position: groupMap.size + 1,
          passageText: jq.passageText,
          imagePath: jq.passageImagePath || null,
          imageAlt: jq.passageTitle || 'Comprehension Passage',
        });
      }
    }

    const seenIds = new Set<string>();
    const seenStems = new Set<string>();
    const rawQuestions: any[] = [];

    if (dbQuestions && dbQuestions.length > 0) {
      for (const dq of dbQuestions) {
        const stem = (dq.question_text || dq.question || '').trim();
        seenIds.add(dq.id);
        if (stem) seenStems.add(stem.toLowerCase());
        rawQuestions.push(dq);
      }
    }
    for (let idx = 0; idx < jsonQs.length; idx++) {
      const jq = jsonQs[idx];
      const qId = jq.id || `q-${idx + 1}`;
      const stem = (jq.question || jq.questionText || '').trim();
      if (seenIds.has(qId) || (stem && seenStems.has(stem.toLowerCase()))) {
        continue;
      }
      seenIds.add(qId);
      if (stem) seenStems.add(stem.toLowerCase());
      rawQuestions.push(jq);
    }

    if (rawQuestions.length === 0) {
      return NextResponse.json(
        { error: 'Questions for this free mock test are still being finalized.' },
        { status: 400 }
      );
    }

    const sanitizedQuestions = rawQuestions.map((q: any, idx: number) => {
      const qText = q.questionText || q.question_text || q.question || '';
      const qTextBn = q.questionTextBn || q.question_text_bn || q.questionBn || undefined;
      const gId = q.groupId || q.group_id || null;
      const grp = gId ? groupMap.get(gId) : null;

      return {
        id: q.id || `q-${idx + 1}`,
        position: idx + 1,
        questionText: qText,
        question: qText,
        questionTextBn: qTextBn,
        questionBn: qTextBn,
        options: q.options || [],
        optionsBn: q.optionsBn || q.options_bn || undefined,
        groupId: gId,
        passageText: grp?.passageText || q.passageText || null,
        passageTitle: grp?.imageAlt || q.passageTitle || null,
        passageImagePath: grp?.imagePath || q.passageImagePath || null,
        imagePath: q.imagePath || q.image_path || null,
        imageAlt: q.imageAlt || q.image_alt || null,
        imageWidth: q.imageWidth || q.image_width || null,
        imageHeight: q.imageHeight || q.image_height || null,
      };
    });

    const durationMinutes = Number(testRecord.duration_minutes || 30);

    return NextResponse.json(
      {
        success: true,
        test: {
          id: testRecord.id,
          title: testRecord.title,
          subject: testRecord.subject || 'General',
          durationMinutes,
          totalMarks: Number(testRecord.total_marks || sanitizedQuestions.length),
          marksPerQuestion: Number(testRecord.marks_per_question || 1),
          negativeMarking: Number(testRecord.negative_marking || 0),
          questionCount: sanitizedQuestions.length,
        },
        questions: sanitizedQuestions,
        questionGroups: Array.from(groupMap.values()),
        serverNow: new Date().toISOString(),
      },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to start free mock test';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
