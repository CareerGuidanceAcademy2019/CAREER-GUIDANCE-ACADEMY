import { NextResponse } from 'next/server';
import { createServerSupabase, createAdminSupabase, requireActiveSession } from '@/lib/supabase/server';
import { checkRateLimit, createRateLimitResponse, getClientIp, RATE_LIMIT_RULES } from '@/lib/rateLimit';
import { INITIAL_SEED_DATA, MockQuestionOption, getOptionText } from '@/data/initialSeedData';
import { checkTestWindow, isAdminRole, isTestPublished } from '@/lib/mockTestAccess';
import { isFreeMockTest } from '@/lib/freeMockTest';

// Track attempts that already received a one-time disconnect recovery grace extension
const graceGrantedAttemptIds = new Set<string>();

// Normalized course and series mappings for strict access isolation
const TET_P1_KEYS = new Set([
  'series-ttet-paper1',
  'crs-tet-1-online',
  'crs-tet-1-offline',
  'crs-tet-1',
]);

const TET_P2_SCI_KEYS = new Set([
  'series-ttet-paper2-sci',
  'crs-tet-2-sci-online',
  'crs-tet-2-sci-offline',
  'crs-tet-2-sci',
]);

const TET_P2_SOC_KEYS = new Set([
  'series-ttet-paper2-soc',
  'crs-tet-2-sst-online',
  'crs-tet-2-sst-offline',
  'crs-tet-2-sst',
  'crs-tet-2-soc',
  'crs-tet-2-arts-online',
  'crs-tet-2-arts-offline',
  'crs-tet-2-arts',
]);

const STGT_SOC_KEYS = new Set([
  'series-stgt-soc',
  'crs-stgt-sst-online',
  'crs-stgt-sst-offline',
  'crs-stgt-sst',
]);

const STGT_PURE_SCI_KEYS = new Set([
  'series-stgt-pure-sci',
  'crs-stgt-pure-sci-online',
  'crs-stgt-pure-sci-offline',
  'crs-stgt-pure-sci',
]);

const STGT_BIO_SCI_KEYS = new Set([
  'series-stgt-bio-sci',
  'crs-stgt-bio-sci-online',
  'crs-stgt-bio-sci-offline',
  'crs-stgt-bio-sci',
]);

const TPSC_COMBINED_KEYS = new Set([
  'series-tpsc-combined',
  'crs-tpsc-combined-online',
  'crs-tpsc-combined-offline',
  'crs-tpsc-combined',
  'crs-jrbt-online',
  'crs-jrbt-offline',
  'crs-jrbt',
]);

const TCS_TPS_KEYS = new Set([
  'series-tcs-tps',
  'crs-tcs-tps-online',
  'crs-tcs-tps-offline',
  'crs-tcs-tps',
]);

const BANKING_SSC_KEYS = new Set([
  'series-banking-ssc',
  'crs-banking-online',
  'crs-banking-offline',
  'crs-banking',
]);

const SCHOOL_FOUNDATION_KEYS = new Set([
  'series-school-foundation',
  'crs-school-7',
  'crs-school-8',
  'crs-school-9',
  'crs-school-10',
]);

function getMatchingAllowedKeys(targetKey: string, title?: string): { keys: Set<string>; sectionLabel: string } {
  const normKey = targetKey?.toLowerCase() || '';
  const normTitle = title?.toLowerCase() || '';

  // 1. Direct ID / Key matching
  if (TET_P2_SOC_KEYS.has(normKey)) {
    return { keys: TET_P2_SOC_KEYS, sectionLabel: 'Tripura TET Paper-II (Social Studies)' };
  }
  if (TET_P2_SCI_KEYS.has(normKey)) {
    return { keys: TET_P2_SCI_KEYS, sectionLabel: 'Tripura TET Paper-II (Science & Mathematics)' };
  }
  if (TET_P1_KEYS.has(normKey)) {
    return { keys: TET_P1_KEYS, sectionLabel: 'Tripura TET Paper-I' };
  }
  if (STGT_SOC_KEYS.has(normKey)) {
    return { keys: STGT_SOC_KEYS, sectionLabel: 'TRBT STGT (Social Science)' };
  }
  if (STGT_PURE_SCI_KEYS.has(normKey)) {
    return { keys: STGT_PURE_SCI_KEYS, sectionLabel: 'TRBT STGT (Pure Science)' };
  }
  if (STGT_BIO_SCI_KEYS.has(normKey)) {
    return { keys: STGT_BIO_SCI_KEYS, sectionLabel: 'TRBT STGT (Biological Science)' };
  }
  if (TPSC_COMBINED_KEYS.has(normKey)) {
    return { keys: TPSC_COMBINED_KEYS, sectionLabel: 'TPSC Combined Services & JRBT' };
  }
  if (TCS_TPS_KEYS.has(normKey)) {
    return { keys: TCS_TPS_KEYS, sectionLabel: 'TCS / TPS Civil & Police Services' };
  }
  if (BANKING_SSC_KEYS.has(normKey)) {
    return { keys: BANKING_SSC_KEYS, sectionLabel: 'Banking IBPS/SBI, SSC & Railway' };
  }
  if (SCHOOL_FOUNDATION_KEYS.has(normKey)) {
    return { keys: SCHOOL_FOUNDATION_KEYS, sectionLabel: 'School Foundation Wings (Classes VII-X)' };
  }

  // 2. Strict Title / Subject Fallback
  if (normTitle.includes('bio') && (normTitle.includes('stgt') || normTitle.includes('botany') || normTitle.includes('zoology'))) {
    return { keys: STGT_BIO_SCI_KEYS, sectionLabel: 'TRBT STGT (Biological Science)' };
  }
  if (normTitle.includes('pure') && (normTitle.includes('stgt') || normTitle.includes('physics') || normTitle.includes('chemistry'))) {
    return { keys: STGT_PURE_SCI_KEYS, sectionLabel: 'TRBT STGT (Pure Science)' };
  }
  if (normTitle.includes('stgt')) {
    return { keys: STGT_SOC_KEYS, sectionLabel: 'TRBT STGT (Social Science)' };
  }
  if (normTitle.includes('tcs') || normTitle.includes('tps') || normTitle.includes('police service')) {
    return { keys: TCS_TPS_KEYS, sectionLabel: 'TCS / TPS Civil & Police Services' };
  }
  if (normTitle.includes('tpsc') || normTitle.includes('jrbt')) {
    return { keys: TPSC_COMBINED_KEYS, sectionLabel: 'TPSC Combined Services & JRBT' };
  }
  if (normTitle.includes('banking') || normTitle.includes('ibps') || normTitle.includes('sbi') || normTitle.includes('railway') || normTitle.includes('cgl')) {
    return { keys: BANKING_SSC_KEYS, sectionLabel: 'Banking IBPS/SBI, SSC & Railway' };
  }
  if (normTitle.includes('tbse') || normTitle.includes('cbse') || normTitle.includes('class x') || normTitle.includes('class 10') || normTitle.includes('class ix') || normTitle.includes('class 9')) {
    return { keys: SCHOOL_FOUNDATION_KEYS, sectionLabel: 'School Foundation Wings (Classes VII-X)' };
  }

  if (
    normTitle.includes('social') ||
    normTitle.includes('arts') ||
    normTitle.includes('sst') ||
    normTitle.includes('history') ||
    normTitle.includes('geography') ||
    normTitle.includes('polity')
  ) {
    return { keys: TET_P2_SOC_KEYS, sectionLabel: 'Tripura TET Paper-II (Social Studies)' };
  }

  if (
    normTitle.includes('science') ||
    normTitle.includes('math')
  ) {
    return { keys: TET_P2_SCI_KEYS, sectionLabel: 'Tripura TET Paper-II (Science & Mathematics)' };
  }

  // Ensure "paper-ii" does not accidentally match "paper-i"
  const isExplicitP2 = /\b(paper[\s\-_]?(?:2|ii)|tet[\s\-_]?2)\b/i.test(normTitle);
  if (
    !isExplicitP2 &&
    (/\b(paper[\s\-_]?(?:1|i)|tet[\s\-_]?1)\b/i.test(normTitle) ||
      normTitle.includes('evs'))
  ) {
    return { keys: TET_P1_KEYS, sectionLabel: 'Tripura TET Paper-I' };
  }

  return { keys: new Set([normKey].filter(Boolean)), sectionLabel: 'Enrolled Course / Series' };
}

export async function POST(request: Request) {
  try {
    const active = await requireActiveSession(request);
    if (!active) {
      return NextResponse.json({ error: 'Please sign in again to start the mock test.' }, { status: 401 });
    }
    const { user, role } = active;

    const ip = getClientIp(request);
    const rateRes = await checkRateLimit(
      `start_test_${user.id}_${ip}`,
      RATE_LIMIT_RULES.MOCK_START.limit,
      RATE_LIMIT_RULES.MOCK_START.windowSeconds
    );
    if (!rateRes.allowed) {
      return createRateLimitResponse(rateRes);
    }

    const body = await request.json();
    const { testId } = body;

    if (!testId) {
      return NextResponse.json({ error: 'Missing testId parameter.' }, { status: 400 });
    }

    // Authoritative Server-side Verification & Question Retrieval via Admin Client
    const admin = createAdminSupabase();
    const isAdmin = isAdminRole(role);

    // Retrieve test record
    const { data: dbTest } = await admin
      .from('mock_tests')
      .select('*')
      .eq('id', testId)
      .maybeSingle();

    // Fallback to seed test if not found in db
    const seedTest = INITIAL_SEED_DATA.mockTests.find((t) => t.id === testId);
    const testRecord = dbTest || seedTest;

    if (!testRecord) {
      return NextResponse.json({ error: 'Test not found or no longer available.' }, { status: 404 });
    }

    // Check test live status, free-mock isolation & exam window (Admins can preview any status/window)
    if (!isAdmin && isFreeMockTest(testRecord as any)) {
      return NextResponse.json(
        { error: 'Please attempt Free Mock Tests from the Free Mock Tests portal.' },
        { status: 403 }
      );
    }
    const isLive = isTestPublished(testRecord.status);
    if (!isAdmin && !isLive) {
      return NextResponse.json({ error: 'This mock test is currently unpublished or not yet launched live by administrators.' }, { status: 403 });
    }
    if (!isAdmin) {
      const win = checkTestWindow(testRecord as any, 0);
      if (!win.open) {
        return NextResponse.json({ error: win.reason || 'Test window is currently closed.' }, { status: 403 });
      }
    }

    // 2.5 Multi-Attempt Enforcement: Limit to configured attempts_allowed
    if (!isAdmin) {
      const [{ data: pastTestAttempts }, { data: pastMockAttempts }] = await Promise.all([
        admin
          .from('test_attempts')
          .select('id, submitted_at')
          .eq('test_id', testId)
          .eq('student_id', user.id),
        admin
          .from('mock_attempts')
          .select('id, submitted_at')
          .eq('test_id', testId)
          .eq('student_id', user.id),
      ]);

      const submittedTestCount = (pastTestAttempts || []).filter((a: any) => a.submitted_at != null).length;
      const submittedMockCount = (pastMockAttempts || []).filter((a: any) => a.submitted_at != null).length;
      const totalSubmitted = Math.max(submittedTestCount, submittedMockCount);
      const maxAllowed = Number((testRecord as any).attempts_allowed || (testRecord as any).attemptsAllowed || 1);

      if (totalSubmitted >= maxAllowed) {
        return NextResponse.json(
          {
            error:
              `Attempt Limit Reached: You have completed all ${maxAllowed} permitted attempt(s) for this mock test. You can review your scorecard and solutions.`,
            alreadyAttempted: true,
            attemptsUsed: totalSubmitted,
            attemptsAllowed: maxAllowed,
          },
          { status: 403 }
        );
      }
    }

    // 3. Strict Enrollment Verification (Course Isolation + Combined Course Bundles + Free Tests)
    if (!isAdmin) {
      const testCourseId = (testRecord.course_id || testRecord.courseId || '').toString();
      const testSeriesId = (testRecord.series_id || testRecord.seriesId || '').toString();
      const testTitle = (testRecord.title || '').toString();
      const isFreeTest = Boolean(
        (testRecord as any).is_free ||
          (testRecord as any).isFree ||
          Number((testRecord as any).price ?? 1) === 0
      );

      let hasValidEnrollment = isFreeTest;
      const { keys: allowedKeys, sectionLabel } = getMatchingAllowedKeys(testSeriesId || testCourseId, testTitle);
      if (testId) allowedKeys.add(testId.toLowerCase());
      if (testCourseId) allowedKeys.add(testCourseId.toLowerCase());
      if (testSeriesId) allowedKeys.add(testSeriesId.toLowerCase());

      if (!hasValidEnrollment) {
        // Fetch student enrollments, series enrollments, and verified payments in parallel
        const [{ data: seriesEnrs }, { data: courseEnrs }, { data: verifiedPayments }] = await Promise.all([
          admin.from('series_enrollments').select('series_id, access_valid_until').eq('student_id', user.id),
          admin.from('enrollments').select('course_id, access_valid_until').eq('student_id', user.id),
          admin
            .from('fee_payments')
            .select('item_id, course_id, status')
            .eq('student_id', user.id)
            .in('status', ['Verified', 'Paid', 'Approved']),
        ]);

        const now = Date.now();
        const enrolledCourseIds = new Set<string>();
        const expiredKeys = new Set<string>();

        if (seriesEnrs && seriesEnrs.length > 0) {
          for (const se of seriesEnrs) {
            const sid = se.series_id?.toLowerCase();
            if (sid) {
              if (!se.access_valid_until || new Date(se.access_valid_until).getTime() > now) {
                if (allowedKeys.has(sid)) {
                  hasValidEnrollment = true;
                  break;
                }
              } else {
                expiredKeys.add(sid);
              }
            }
          }
        }

        if (!hasValidEnrollment && courseEnrs && courseEnrs.length > 0) {
          for (const ce of courseEnrs) {
            const cid = ce.course_id?.toLowerCase();
            if (!ce.access_valid_until || new Date(ce.access_valid_until).getTime() > now) {
              if (ce.course_id) enrolledCourseIds.add(ce.course_id);
              if (cid && allowedKeys.has(cid)) {
                hasValidEnrollment = true;
                break;
              }
            } else if (cid) {
              expiredKeys.add(cid);
            }
          }
        }

        if (!hasValidEnrollment && verifiedPayments && verifiedPayments.length > 0) {
          for (const vp of verifiedPayments) {
            const itemKey = (vp.item_id || '').toLowerCase();
            const courseKey = (vp.course_id || '').toLowerCase();
            if (vp.course_id && !expiredKeys.has(courseKey)) enrolledCourseIds.add(vp.course_id);
            if (vp.item_id && !expiredKeys.has(itemKey)) enrolledCourseIds.add(vp.item_id);
            if (
              (itemKey && !expiredKeys.has(itemKey) && allowedKeys.has(itemKey)) ||
              (courseKey && !expiredKeys.has(courseKey) && allowedKeys.has(courseKey))
            ) {
              hasValidEnrollment = true;
              break;
            }
          }
        }

        // Check Combined Course Bundles (courses that bundle this mock test or series)
        if (!hasValidEnrollment && enrolledCourseIds.size > 0) {
          const { data: bundledCourses } = await admin
            .from('courses')
            .select('id, bundled_test_ids')
            .in('id', Array.from(enrolledCourseIds));

          if (bundledCourses && bundledCourses.length > 0) {
            for (const bc of bundledCourses) {
              const bTests: string[] = Array.isArray(bc.bundled_test_ids) ? bc.bundled_test_ids : [];
              if (
                bTests.includes(testId) ||
                (testSeriesId && bTests.includes(testSeriesId)) ||
                bTests.some((s) => allowedKeys.has(String(s).toLowerCase()))
              ) {
                hasValidEnrollment = true;
                break;
              }
            }
          }
        }

        if (!hasValidEnrollment) {
          return NextResponse.json(
            {
              error: `Access Restricted: You are not enrolled in ${sectionLabel}. Enrolling in a specific mock test series or course gives you access only to that specific section's tests.`,
            },
            { status: 403 }
          );
        }
      }
    }

    // 4. Retrieve Question Groups & Questions (Unifying mock_questions table and test.questions JSONB)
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
    if (Array.isArray(testRecord.questionGroups)) {
      for (const g of testRecord.questionGroups) {
        if (g && g.id && !groupMap.has(g.id)) {
          groupMap.set(g.id, {
            id: g.id,
            testId: g.testId || testId,
            position: g.position || groupMap.size + 1,
            passageText: g.passageText || g.passage_text || '',
            imagePath: g.imagePath || g.image_path || null,
            imageAlt: g.imageAlt || g.image_alt || null,
          });
        }
      }
    }

    const jsonQs = Array.isArray(testRecord.questions) && testRecord.questions.length > 0
      ? testRecord.questions
      : seedTest && Array.isArray(seedTest.questions)
        ? seedTest.questions
        : [];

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

    const rawGroups = Array.from(groupMap.values());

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
        { error: 'Questions for this mock test are currently being finalized by the faculty. Please check back shortly.' },
        { status: 400 }
      );
    }

    // 5. Sanitize and Strip Answer Keys & Explanations for Student Security
    const sanitizedQuestions = rawQuestions.map((q: any, idx: number) => {
      const qText = q.questionText || q.question_text || q.question || '';
      const qTextBn = q.questionTextBn || q.question_text_bn || q.questionBn || undefined;
      const opts = q.options || [];
      const optsBn = q.optionsBn || q.options_bn || undefined;
      const gId = q.groupId || q.group_id || null;
      const grp = gId ? groupMap.get(gId) : null;

      return {
        id: q.id || `q-${idx + 1}`,
        position: idx + 1,
        questionText: qText,
        question: qText,
        questionTextBn: qTextBn,
        questionBn: qTextBn,
        options: opts,
        optionsBn: optsBn,
        groupId: gId,
        passageText: grp?.passageText || q.passageText || null,
        passageTitle: grp?.imageAlt || q.passageTitle || null,
        passageImagePath: grp?.imagePath || q.passageImagePath || null,
        imagePath: q.imagePath || q.image_path || null,
        imageAlt: q.imageAlt || q.image_alt || null,
        imageWidth: q.imageWidth || q.image_width || null,
        imageHeight: q.imageHeight || q.image_height || null,
        // Answer keys MUST NEVER be leaked to students prior to submission
        correctOptionIndex: -1,
        explanation: '',
        explanationBn: '',
      };
    });

    // 7. Ensure in-progress attempt is initiated in mock_attempts (with smart timer recovery for disconnected students)
    const serverNowDate = new Date();
    const serverNowIso = serverNowDate.toISOString();
    const durationMinutes = Number(testRecord.duration_minutes || testRecord.durationMinutes || 30);
    const durationSeconds = Math.max(60, durationMinutes * 60);

    let startedAt = serverNowIso;
    let savedAnswers: Record<string, number> = {};
    if (!isAdmin) {
      // Look for an existing in-progress (unsubmitted) attempt (grace_used column optional until migration 0028 runs)
      let inProgressAtt: any = null;
      const withGraceRes = await admin
        .from('mock_attempts')
        .select('id, started_at, submitted_at, answers, attempt_number, grace_used')
        .eq('test_id', testId)
        .eq('student_id', user.id)
        .is('submitted_at', null)
        .order('started_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (withGraceRes.error && /grace_used/i.test(withGraceRes.error.message || '')) {
        const fallbackRes = await admin
          .from('mock_attempts')
          .select('id, started_at, submitted_at, answers, attempt_number')
          .eq('test_id', testId)
          .eq('student_id', user.id)
          .is('submitted_at', null)
          .order('started_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        inProgressAtt = fallbackRes.data;
      } else {
        inProgressAtt = withGraceRes.data;
      }

      if (inProgressAtt) {
        savedAnswers = (inProgressAtt.answers as Record<string, number>) || {};
        const hasSavedAnswers = Object.keys(savedAnswers).length > 0;
        const alreadyUsedGrace = Boolean(inProgressAtt.grace_used) || graceGrantedAttemptIds.has(inProgressAtt.id);
        const prevStartMs = inProgressAtt.started_at ? new Date(inProgressAtt.started_at).getTime() : serverNowDate.getTime();
        const elapsedSecs = Math.max(0, Math.floor((serverNowDate.getTime() - prevStartMs) / 1000));
        const remainingSecs = durationSeconds - elapsedSecs;

        const persistGraceStart = async (newStartIso: string) => {
          const upd = await admin
            .from('mock_attempts')
            .update({ started_at: newStartIso, grace_used: true })
            .eq('id', inProgressAtt.id);
          if (upd.error && /grace_used/i.test(upd.error.message || '')) {
            await admin
              .from('mock_attempts')
              .update({ started_at: newStartIso })
              .eq('id', inProgressAtt.id);
          }
        };

        if (!hasSavedAnswers && elapsedSecs > 60 && elapsedSecs <= 600 && !alreadyUsedGrace) {
          // One-time recovery if student disconnected within first 10 mins with 0 saved answers
          if (graceGrantedAttemptIds.size > 5000) graceGrantedAttemptIds.clear();
          graceGrantedAttemptIds.add(inProgressAtt.id);
          startedAt = serverNowIso;
          await persistGraceStart(startedAt);
        } else if (
          hasSavedAnswers &&
          remainingSecs < 300 &&
          remainingSecs > -120 &&
          !alreadyUsedGrace
        ) {
          // One-time 5-minute grace recovery for an active student who disconnected right before finish
          if (graceGrantedAttemptIds.size > 5000) graceGrantedAttemptIds.clear();
          graceGrantedAttemptIds.add(inProgressAtt.id);
          const graceSeconds = Math.min(durationSeconds, 300);
          startedAt = new Date(serverNowDate.getTime() - (durationSeconds - graceSeconds) * 1000).toISOString();
          await persistGraceStart(startedAt);
        } else {
          startedAt = inProgressAtt.started_at || serverNowIso;
        }
      } else {
        const { count: prevCount } = await admin
          .from('mock_attempts')
          .select('id', { count: 'exact', head: true })
          .eq('test_id', testId)
          .eq('student_id', user.id)
          .not('submitted_at', 'is', null);

        const nextAttemptNum = (prevCount || 0) + 1;

        const { data: newAtt } = await admin
          .from('mock_attempts')
          .insert({
            test_id: testId,
            student_id: user.id,
            started_at: startedAt,
            attempt_number: nextAttemptNum,
            answers: {},
          })
          .select('id, started_at')
          .maybeSingle();
        if (newAtt?.started_at) {
          startedAt = newAtt.started_at;
        }
      }
    }

    return NextResponse.json({
      success: true,
      testId: testRecord.id,
      title: testRecord.title,
      durationMinutes,
      totalMarks: Number(testRecord.total_marks || testRecord.totalMarks || 30),
      negativeMarking: Number(testRecord.negative_marking ?? testRecord.negativeMarking ?? 0),
      serverNow: serverNowIso,
      startedAt,
      savedAnswers,
      questionGroups: rawGroups,
      questions: sanitizedQuestions,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to start test';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
