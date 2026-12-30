-- 0030_security_and_schema_hardening.sql
-- Maintenance & Security Hardening Migration:
-- 1. Scrub plaintext login_password from auth.users.raw_user_meta_data
-- 2. Define missing public.my_profile_role() & reconcile out-of-band columns
-- 3. Revoke legacy payment-bypass RPCs (enroll_in_course, pay_course_due)
-- 4. Column-restrict public.mock_tests (hide questions/drive_link) & public.study_materials (hide drive_link/preview_sections)
-- 5. Drop direct student INSERT/UPDATE policies on public.mock_attempts
-- 6. Fix signout_all_devices(), is_test_enrolled() expiry bypass, submit_mock_attempt() cleared-answer penalty, get_test_solutions() session check
-- 7. Revoke PUBLIC/anon execute on sensitive SECURITY DEFINER RPCs
-- 8. Update security_audit_log event_type check constraint, drop duplicate policies, add covering indexes

-- =====================================================================
-- 1. Scrub plaintext login_password from auth.users.raw_user_meta_data
-- =====================================================================
UPDATE auth.users
   SET raw_user_meta_data = raw_user_meta_data - 'login_password'
 WHERE raw_user_meta_data ? 'login_password';

-- =====================================================================
-- 2. Define missing public.my_profile_role() & reconcile out-of-band columns
-- =====================================================================
CREATE OR REPLACE FUNCTION public.my_profile_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT role::text FROM public.profiles WHERE id = (SELECT auth.uid());
$$;

REVOKE EXECUTE ON FUNCTION public.my_profile_role() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_profile_role() TO authenticated;

ALTER TABLE public.courses
  ADD COLUMN IF NOT EXISTS online_class_link text,
  ADD COLUMN IF NOT EXISTS faculty_name text,
  ADD COLUMN IF NOT EXISTS bundled_material_ids text[] NOT NULL DEFAULT ARRAY[]::text[],
  ADD COLUMN IF NOT EXISTS bundled_test_ids text[] NOT NULL DEFAULT ARRAY[]::text[],
  ADD COLUMN IF NOT EXISTS is_package_bundle boolean NOT NULL DEFAULT false;

ALTER TABLE public.fee_payments
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'Verified',
  ADD COLUMN IF NOT EXISTS reviewed_by text,
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS screenshot_url text,
  ADD COLUMN IF NOT EXISTS rejection_reason text;

ALTER TABLE public.study_materials
  ADD COLUMN IF NOT EXISTS series_id text,
  ADD COLUMN IF NOT EXISTS ca_category text,
  ADD COLUMN IF NOT EXISTS drive_link text,
  ADD COLUMN IF NOT EXISTS access_scope text;

ALTER TABLE public.mock_tests
  ADD COLUMN IF NOT EXISTS subject text,
  ADD COLUMN IF NOT EXISTS drive_link text,
  ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE public.mock_question_papers
  ADD COLUMN IF NOT EXISTS page_count integer;

-- =====================================================================
-- 3. Revoke legacy payment-bypass RPCs
-- =====================================================================
DO $$
BEGIN
  REVOKE EXECUTE ON FUNCTION public.enroll_in_course(text, text, text, uuid) FROM PUBLIC, anon, authenticated;
EXCEPTION WHEN undefined_function THEN NULL;
END $$;

DO $$
BEGIN
  REVOKE EXECUTE ON FUNCTION public.pay_course_due(text, numeric, text, text, uuid) FROM PUBLIC, anon, authenticated;
EXCEPTION WHEN undefined_function THEN NULL;
END $$;

-- =====================================================================
-- 4. Column-restrict mock_tests (hide questions JSONB & drive_link)
--    and study_materials (hide drive_link & preview_sections)
-- =====================================================================
REVOKE SELECT ON public.mock_tests FROM anon, authenticated;
GRANT SELECT (
  id, title, course_id, series_id, subject_id, subject, batch_name,
  duration_minutes, total_marks, marks_per_question, negative_marking,
  scheduled_date, status, content_status, test_type, test_no,
  question_count, attempts_allowed, window_start, window_end, window_hours,
  show_solutions, shuffle, purge_after, retention_days,
  archive_downloaded_at, purge_requires_archive, created_at
) ON public.mock_tests TO authenticated;

REVOKE SELECT ON public.study_materials FROM anon, authenticated;
GRANT SELECT (
  id, title, course_id, series_id, type, ca_category, access_scope,
  subject, author, pages, file_size, uploaded_date, description, price
) ON public.study_materials TO authenticated;

-- =====================================================================
-- 5. Drop direct student INSERT/UPDATE policies on mock_attempts
-- =====================================================================
DROP POLICY IF EXISTS "mock_attempts: own insert" ON public.mock_attempts;
DROP POLICY IF EXISTS "mock_attempts: own update" ON public.mock_attempts;

-- =====================================================================
-- 6. Fix signout_all_devices() to delete ALL sessions for caller
-- =====================================================================
CREATE OR REPLACE FUNCTION public.signout_all_devices()
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := (SELECT auth.uid());
BEGIN
  IF v_user_id IS NULL THEN
    RETURN false;
  END IF;
  DELETE FROM auth.sessions WHERE user_id = v_user_id;
  RETURN true;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.signout_all_devices() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.signout_all_devices() TO authenticated;

-- =====================================================================
-- 7. Fix is_test_enrolled(text): expired enrollments must NOT fall back to fee_payments
-- =====================================================================
CREATE OR REPLACE FUNCTION public.is_test_enrolled(p_test_id text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_test record;
  v_series_price numeric := NULL;
  v_has_expired_series boolean := false;
  v_has_expired_course boolean := false;
BEGIN
  IF v_uid IS NULL THEN RETURN false; END IF;
  IF public.is_admin() OR public.is_faculty() THEN RETURN true; END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = v_uid AND p.status = 'Active'
  ) THEN
    RETURN false;
  END IF;

  SELECT t.id, t.series_id, t.course_id
    INTO v_test
    FROM public.mock_tests t
   WHERE t.id = p_test_id;

  IF NOT FOUND THEN RETURN false; END IF;

  -- Check if series is explicitly free (price <= 0)
  IF v_test.series_id IS NOT NULL THEN
    SELECT ms.price INTO v_series_price
      FROM public.mock_series ms
     WHERE ms.id = v_test.series_id;
    IF v_series_price IS NOT NULL AND v_series_price <= 0 THEN
      RETURN true;
    END IF;
  ELSIF v_test.course_id IS NULL THEN
    RETURN true;
  END IF;

  -- Direct series enrollment or mapped course enrollment (with expiry check)
  IF v_test.series_id IS NOT NULL THEN
    IF public.is_series_enrolled(v_test.series_id) THEN
      RETURN true;
    END IF;
    SELECT EXISTS (
      SELECT 1 FROM public.series_enrollments se
      WHERE se.student_id = v_uid
        AND se.series_id = v_test.series_id
        AND se.access_valid_until IS NOT NULL
        AND se.access_valid_until < now()
    ) INTO v_has_expired_series;
  END IF;

  IF v_test.course_id IS NOT NULL THEN
    IF public.is_enrolled(v_test.course_id) THEN
      RETURN true;
    END IF;
    SELECT EXISTS (
      SELECT 1 FROM public.enrollments e
      WHERE e.student_id = v_uid
        AND e.course_id = v_test.course_id
        AND e.access_valid_until IS NOT NULL
        AND e.access_valid_until < now()
    ) INTO v_has_expired_course;
  END IF;

  -- Verified fee_payments fallback ONLY when matching enrollment is not explicitly expired
  IF NOT v_has_expired_series AND NOT v_has_expired_course THEN
    IF EXISTS (
      SELECT 1 FROM public.fee_payments fp
      WHERE fp.student_id = v_uid
        AND fp.status IN ('Paid', 'Verified', 'Approved')
        AND (
          fp.course_id = p_test_id
          OR fp.item_id = p_test_id
          OR (v_test.series_id IS NOT NULL AND NOT v_has_expired_series AND (fp.course_id = v_test.series_id OR fp.item_id = v_test.series_id))
          OR (v_test.course_id IS NOT NULL AND NOT v_has_expired_course AND (fp.course_id = v_test.course_id OR fp.item_id = v_test.course_id))
        )
    ) THEN
      RETURN true;
    END IF;
  END IF;

  -- Course bundle enrollment (courses.bundled_test_ids is text[])
  IF EXISTS (
    SELECT 1
    FROM public.courses c
    WHERE (
      p_test_id = ANY(COALESCE(c.bundled_test_ids, ARRAY[]::text[]))
      OR (v_test.series_id IS NOT NULL AND v_test.series_id = ANY(COALESCE(c.bundled_test_ids, ARRAY[]::text[])))
    )
    AND (
      public.is_enrolled(c.id)
      OR (
        NOT EXISTS (
          SELECT 1 FROM public.enrollments e2
          WHERE e2.student_id = v_uid
            AND e2.course_id = c.id
            AND e2.access_valid_until IS NOT NULL
            AND e2.access_valid_until < now()
        )
        AND EXISTS (
          SELECT 1 FROM public.fee_payments fp2
          WHERE fp2.student_id = v_uid
            AND (fp2.course_id = c.id OR fp2.item_id = c.id)
            AND fp2.status IN ('Paid', 'Verified', 'Approved')
        )
      )
    )
  ) THEN
    RETURN true;
  END IF;

  RETURN false;
END;
$function$;

-- =====================================================================
-- 8. Fix submit_mock_attempt(): treat cleared answer (< 0) as unattempted
-- =====================================================================
CREATE OR REPLACE FUNCTION public.submit_mock_attempt(
  p_test_id text,
  p_answers jsonb,
  p_time_taken_seconds integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'auth', 'pg_temp'
AS $function$
DECLARE
  v_student uuid := (SELECT auth.uid());
  v_is_admin boolean := public.is_admin();
  v_test public.mock_tests%rowtype;
  v_now timestamptz := now();
  v_attempt public.mock_attempts%rowtype;
  v_submitted_count int := 0;
  v_max_attempts int := 1;
  v_q record;
  v_q_json jsonb;
  v_chosen jsonb;
  v_chosen_idx int;
  v_correct int := 0;
  v_wrong int := 0;
  v_unattempted int := 0;
  v_score numeric := 0;
  v_accuracy numeric := 0;
  v_duration_secs int;
  v_actual_time int;
BEGIN
  IF v_student IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF NOT public.is_current_session_active() THEN
    RAISE EXCEPTION 'SESSION_REVOKED: Your account has been signed in on another device.';
  END IF;

  PERFORM set_config('cga.trusted_submit', 'true', true);

  SELECT * INTO v_test FROM public.mock_tests WHERE id = p_test_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Test not found'; END IF;

  IF NOT v_is_admin AND (
    lower(COALESCE(v_test.batch_name, '')) = 'free mock test'
    OR (v_test.series_id IS NULL AND v_test.course_id IS NULL)
  ) THEN
    RAISE EXCEPTION 'Free mock tests are evaluated without saving results.';
  END IF;

  IF NOT v_is_admin THEN
    IF lower(COALESCE(v_test.status, '')) NOT IN ('published', 'launched', 'ready') THEN
      RAISE EXCEPTION 'Access denied: Test is not published.';
    END IF;

    IF v_test.window_start IS NOT NULL AND v_now < v_test.window_start THEN
      RAISE EXCEPTION 'Access denied: Test window has not started yet.';
    END IF;

    IF v_test.window_end IS NOT NULL AND v_now > (v_test.window_end + interval '5 minutes') THEN
      RAISE EXCEPTION 'Access denied: Test window has expired.';
    END IF;

    IF NOT public.is_test_enrolled(p_test_id) THEN
      RAISE EXCEPTION 'Access denied: You are not enrolled in this mock test.';
    END IF;
  END IF;

  v_max_attempts := GREATEST(1, COALESCE(v_test.attempts_allowed, 1));

  SELECT count(*) INTO v_submitted_count
    FROM public.mock_attempts
   WHERE test_id = p_test_id AND student_id = v_student AND submitted_at IS NOT NULL;

  IF v_submitted_count >= v_max_attempts THEN
    RAISE EXCEPTION 'Maximum attempts reached (% allowed).', v_max_attempts;
  END IF;

  SELECT * INTO v_attempt FROM public.mock_attempts
   WHERE test_id = p_test_id AND student_id = v_student AND submitted_at IS NULL
   ORDER BY started_at DESC
   LIMIT 1
   FOR UPDATE;

  IF NOT FOUND THEN
    INSERT INTO public.mock_attempts (test_id, student_id, started_at, attempt_number)
    VALUES (
      p_test_id,
      v_student,
      v_now - (GREATEST(1, COALESCE(p_time_taken_seconds, 60)) * interval '1 second'),
      v_submitted_count + 1
    )
    RETURNING * INTO v_attempt;
  END IF;

  IF EXISTS (SELECT 1 FROM public.mock_questions WHERE test_id = p_test_id) THEN
    FOR v_q IN (
      SELECT q.id, k.correct_option
        FROM public.mock_questions q
        JOIN public.mock_question_keys k ON k.question_id = q.id
       WHERE q.test_id = p_test_id
       ORDER BY q.position
    ) LOOP
      v_chosen := p_answers -> (v_q.id);
      IF v_chosen IS NULL OR jsonb_typeof(v_chosen) <> 'number' THEN
        v_unattempted := v_unattempted + 1;
      ELSE
        v_chosen_idx := (v_chosen #>> '{}')::int;
        IF v_chosen_idx < 0 THEN
          v_unattempted := v_unattempted + 1;
        ELSIF v_chosen_idx = v_q.correct_option THEN
          v_correct := v_correct + 1;
        ELSE
          v_wrong := v_wrong + 1;
        END IF;
      END IF;
    END LOOP;
  ELSIF v_test.questions IS NOT NULL AND jsonb_typeof(v_test.questions) = 'array' THEN
    FOR v_q_json IN SELECT * FROM jsonb_array_elements(v_test.questions) LOOP
      v_chosen := p_answers -> (v_q_json ->> 'id');
      IF v_chosen IS NULL OR jsonb_typeof(v_chosen) <> 'number' THEN
        v_unattempted := v_unattempted + 1;
      ELSE
        v_chosen_idx := (v_chosen #>> '{}')::int;
        IF v_chosen_idx < 0 THEN
          v_unattempted := v_unattempted + 1;
        ELSIF v_chosen_idx = (v_q_json ->> 'correctOptionIndex')::int THEN
          v_correct := v_correct + 1;
        ELSE
          v_wrong := v_wrong + 1;
        END IF;
      END IF;
    END LOOP;
  END IF;

  v_score := GREATEST(0, (v_correct * COALESCE(v_test.marks_per_question, 1)) - (v_wrong * COALESCE(v_test.negative_marking, 0)));
  IF (v_correct + v_wrong) > 0 THEN
    v_accuracy := round((v_correct::numeric / (v_correct + v_wrong)) * 100, 1);
  ELSE
    v_accuracy := 0;
  END IF;

  v_duration_secs := GREATEST(60, COALESCE(v_test.duration_minutes, 60) * 60);
  v_actual_time := GREATEST(
    1,
    LEAST(
      COALESCE(
        NULLIF(EXTRACT(EPOCH FROM (v_now - v_attempt.started_at))::int, 0),
        NULLIF(p_time_taken_seconds, 0),
        1
      ),
      v_duration_secs
    )
  );

  UPDATE public.mock_attempts
     SET submitted_at = v_now,
         answers = COALESCE(p_answers, '{}'::jsonb),
         score = v_score,
         correct_count = v_correct,
         wrong_count = v_wrong,
         unattempted_count = v_unattempted,
         accuracy = v_accuracy,
         time_taken_seconds = v_actual_time
   WHERE id = v_attempt.id
   RETURNING * INTO v_attempt;

  INSERT INTO public.test_attempts
    (id, test_id, student_id, score, total_marks, correct_count, wrong_count, unattempted_count,
     accuracy, time_taken_minutes, submitted_at, answers)
  VALUES
    (v_attempt.id, p_test_id, v_student, v_score, COALESCE(v_test.total_marks, 30), v_correct, v_wrong,
     v_unattempted, v_accuracy, GREATEST(1, round(v_actual_time::numeric / 60)), v_now,
     COALESCE(p_answers, '{}'::jsonb))
  ON CONFLICT (id) DO UPDATE SET
    score = excluded.score,
    total_marks = excluded.total_marks,
    correct_count = excluded.correct_count,
    wrong_count = excluded.wrong_count,
    unattempted_count = excluded.unattempted_count,
    accuracy = excluded.accuracy,
    time_taken_minutes = excluded.time_taken_minutes,
    submitted_at = excluded.submitted_at,
    answers = excluded.answers;

  RETURN jsonb_build_object(
    'attemptId', v_attempt.id,
    'testId', v_test.id,
    'testTitle', v_test.title,
    'attemptNumber', COALESCE(v_attempt.attempt_number, 1),
    'attemptsAllowed', v_max_attempts,
    'score', v_attempt.score,
    'totalMarks', COALESCE(v_test.total_marks, 30),
    'correctCount', v_attempt.correct_count,
    'wrongCount', v_attempt.wrong_count,
    'unattemptedCount', v_attempt.unattempted_count,
    'accuracy', v_attempt.accuracy,
    'timeTakenSeconds', v_attempt.time_taken_seconds,
    'submittedAt', v_attempt.submitted_at
  );
END $function$;

-- =====================================================================
-- 9. Enforce active single-session check in get_test_solutions()
-- =====================================================================
CREATE OR REPLACE FUNCTION public.get_test_solutions(p_test_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_student uuid := (select auth.uid());
  v_test public.mock_tests%rowtype;
  v_attempt public.mock_attempts%rowtype;
  v_now timestamptz := now();
  v_solutions jsonb;
  v_groups jsonb;
begin
  if v_student is null then raise exception 'Not authenticated'; end if;
  if not public.is_current_session_active() then
    raise exception 'SESSION_REVOKED: Your account has been signed in on another device.';
  end if;

  select * into v_test from public.mock_tests where id = p_test_id;
  if not found then raise exception 'Test not found'; end if;

  if not public.is_admin() then
    select * into v_attempt from public.mock_attempts
     where test_id = p_test_id and student_id = v_student and submitted_at is not null
     order by submitted_at desc limit 1;
    if not found or v_attempt.submitted_at is null then
      raise exception 'You must submit your test attempt before accessing solutions.';
    end if;

    if v_test.show_solutions = 'never' or (lower(coalesce(v_test.batch_name,'')) = 'free mock test' or (v_test.course_id is null and v_test.series_id is null)) then
      raise exception 'Solutions are not available for this test.';
    end if;
    if not public.is_test_enrolled(p_test_id) then
      raise exception 'Access Restricted.';
    end if;
    if v_test.show_solutions = 'after_window' and (v_test.window_end is not null and v_now < v_test.window_end) and v_test.status <> 'closed' then
      raise exception 'Solutions will unlock after the test window closes at %', v_test.window_end;
    end if;
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', g.id,
      'position', g.position,
      'passageText', g.passage_text,
      'imagePath', g.image_path,
      'imageAlt', g.image_alt
    ) order by g.position
  ), '[]'::jsonb) into v_groups
  from public.mock_question_groups g
  where g.test_id = p_test_id;

  if exists (select 1 from public.mock_questions where test_id = p_test_id) then
    select coalesce(jsonb_agg(
      jsonb_build_object(
        'id', q.id,
        'position', q.position,
        'groupId', q.group_id,
        'questionText', q.question_text,
        'options', q.options,
        'questionTextBn', q.question_text_bn,
        'optionsBn', q.options_bn,
        'imagePath', q.image_path,
        'imageAlt', q.image_alt,
        'imageWidth', q.image_width,
        'imageHeight', q.image_height,
        'correctOption', k.correct_option,
        'explanation', k.explanation,
        'explanationBn', k.explanation_bn,
        'explanationImagePath', k.explanation_image_path,
        'explanationImageAlt', k.explanation_image_alt
      ) order by q.position
    ), '[]'::jsonb) into v_solutions
    from public.mock_questions q
    join public.mock_question_keys k on k.question_id = q.id
    where q.test_id = p_test_id;
  elsif v_test.questions is not null and jsonb_typeof(v_test.questions) = 'array' then
    select coalesce(jsonb_agg(
      jsonb_build_object(
        'id', q ->> 'id',
        'position', coalesce((q ->> 'position')::int, 1),
        'groupId', q ->> 'groupId',
        'questionText', coalesce(q ->> 'questionText', q ->> 'question', ''),
        'options', coalesce(q -> 'options', '[]'::jsonb),
        'questionTextBn', coalesce(q ->> 'questionTextBn', q ->> 'questionBn', null),
        'optionsBn', coalesce(q -> 'optionsBn', null),
        'imagePath', q ->> 'imagePath',
        'imageAlt', q ->> 'imageAlt',
        'imageWidth', (q ->> 'imageWidth')::int,
        'imageHeight', (q ->> 'imageHeight')::int,
        'correctOption', coalesce((q ->> 'correctOptionIndex')::int, 0),
        'explanation', coalesce(q ->> 'explanation', ''),
        'explanationBn', coalesce(q ->> 'explanationBn', null),
        'explanationImagePath', q ->> 'explanationImagePath',
        'explanationImageAlt', q ->> 'explanationImageAlt'
      )
    ), '[]'::jsonb) into v_solutions
    from jsonb_array_elements(v_test.questions) q;
  else
    v_solutions := '[]'::jsonb;
  end if;

  return jsonb_build_object(
    'questionGroups', v_groups,
    'questions', v_solutions
  );
end $function$;

-- =====================================================================
-- 10. Revoke PUBLIC & anon execution on sensitive SECURITY DEFINER RPCs
-- =====================================================================
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION public.prune_expired_rate_limits() FROM PUBLIC, anon, authenticated; GRANT EXECUTE ON FUNCTION public.prune_expired_rate_limits() TO service_role; EXCEPTION WHEN undefined_function THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION public.log_security_event(text, text, text, text, text, jsonb) FROM PUBLIC, anon; EXCEPTION WHEN undefined_function THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION public.get_admin_preview_test(text) FROM PUBLIC, anon; EXCEPTION WHEN undefined_function THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION public.purge_mock_test(text, boolean) FROM PUBLIC, anon; EXCEPTION WHEN undefined_function THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION public.get_storage_meter_stats() FROM PUBLIC, anon; EXCEPTION WHEN undefined_function THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION public.extend_mock_test_retention(text, integer) FROM PUBLIC, anon; EXCEPTION WHEN undefined_function THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION public.my_profile_status() FROM PUBLIC, anon; EXCEPTION WHEN undefined_function THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION public.expire_stale_payment_requests() FROM PUBLIC, anon; EXCEPTION WHEN undefined_function THEN NULL; END $$;

-- =====================================================================
-- 11. Expand security_audit_log event_type check, drop duplicate policies, add indexes
-- =====================================================================
ALTER TABLE public.security_audit_log
  DROP CONSTRAINT IF EXISTS security_audit_log_event_type_check;

ALTER TABLE public.security_audit_log
  ADD CONSTRAINT security_audit_log_event_type_check CHECK (
    event_type IN (
      'failed_login',
      'permission_denial',
      'rate_limit_exceeded',
      'setting_changed',
      'suspicious_payload',
      'mfa_challenge',
      'idor_attempt',
      'admin_force_signout',
      'password_changed',
      'email_change_requested',
      'phone_changed'
    )
  );

DROP POLICY IF EXISTS "mock_question_groups: admin all" ON public.mock_question_groups;
DROP POLICY IF EXISTS "mock_question_groups: student select" ON public.mock_question_groups;
DROP POLICY IF EXISTS "announcements: active users read" ON public.announcements;
DROP POLICY IF EXISTS "waiting_list: own or admin read" ON public.waiting_list;

CREATE INDEX IF NOT EXISTS idx_study_materials_series_id ON public.study_materials (series_id);
CREATE INDEX IF NOT EXISTS idx_fee_payments_status_date ON public.fee_payments (status, date DESC);
CREATE INDEX IF NOT EXISTS idx_mock_tests_status_sched ON public.mock_tests (status, scheduled_date DESC);
