-- 0028_security_and_rls_hardening.sql
-- Comprehensive production security lockdown & performance cleanup:
-- 1. Lock down permissive RLS policies on mock_tests, study_materials, site_content, mock_questions, mock_attempts, profiles
-- 2. Revoke direct anon/authenticated SELECT on courses.online_class_link
-- 3. Fix & harden is_test_enrolled() and submit_mock_attempt() (enrollment, published status, window, attempt limits, server timer)
-- 4. Fix Supabase Performance Advisor lints (duplicate indexes, unindexed FKs, auth_rls_initplan)

-- =====================================================================
-- 1. Helper for locking profiles.status against self-reactivation
-- =====================================================================
CREATE OR REPLACE FUNCTION public.my_profile_status()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT status::text FROM public.profiles WHERE id = (SELECT auth.uid());
$$;

REVOKE EXECUTE ON FUNCTION public.my_profile_status() FROM anon;

-- =====================================================================
-- 2. Fix is_test_enrolled(p_test_id text) to match live schema cleanly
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
BEGIN
  IF v_uid IS NULL THEN RETURN false; END IF;
  IF public.is_admin() OR public.is_faculty() THEN RETURN true; END IF;

  -- Require active profile status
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
    -- Standalone unassigned test without course or series
    RETURN true;
  END IF;

  -- Direct series enrollment or mapped course enrollment (with expiry check)
  IF v_test.series_id IS NOT NULL AND public.is_series_enrolled(v_test.series_id) THEN
    RETURN true;
  END IF;

  IF v_test.course_id IS NOT NULL AND public.is_enrolled(v_test.course_id) THEN
    RETURN true;
  END IF;

  -- Verified fee_payments for test, series, or course
  IF EXISTS (
    SELECT 1 FROM public.fee_payments fp
    WHERE fp.student_id = v_uid
      AND fp.status IN ('Paid', 'Verified', 'Approved')
      AND (
        fp.course_id = p_test_id
        OR fp.item_id = p_test_id
        OR (v_test.series_id IS NOT NULL AND (fp.course_id = v_test.series_id OR fp.item_id = v_test.series_id))
        OR (v_test.course_id IS NOT NULL AND (fp.course_id = v_test.course_id OR fp.item_id = v_test.course_id))
      )
  ) THEN
    RETURN true;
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
      OR EXISTS (
        SELECT 1 FROM public.fee_payments fp2
        WHERE fp2.student_id = v_uid
          AND (fp2.course_id = c.id OR fp2.item_id = c.id)
          AND fp2.status IN ('Paid', 'Verified', 'Approved')
      )
    )
  ) THEN
    RETURN true;
  END IF;

  RETURN false;
END;
$function$;

-- =====================================================================
-- 3. Lock down public.mock_tests RLS (drop permissive mock_tests_read_all & duplicates)
-- =====================================================================
DROP POLICY IF EXISTS "mock_tests_read_all" ON public.mock_tests;
DROP POLICY IF EXISTS "mock_tests_admin_write_all" ON public.mock_tests;
DROP POLICY IF EXISTS "tests: admin write" ON public.mock_tests;
DROP POLICY IF EXISTS "tests: enrolled or admin read" ON public.mock_tests;
DROP POLICY IF EXISTS "mock_tests: student select" ON public.mock_tests;
DROP POLICY IF EXISTS "mock_tests: admin all" ON public.mock_tests;

CREATE POLICY "mock_tests: admin all"
  ON public.mock_tests
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "mock_tests: student select"
  ON public.mock_tests
  FOR SELECT
  TO authenticated
  USING (
    public.is_admin()
    OR (
      lower(COALESCE(status, '')) IN ('published', 'launched', 'ready')
      AND public.is_test_enrolled(id)
    )
  );

-- =====================================================================
-- 4. Lock down public.mock_questions RLS (require published + window started)
-- =====================================================================
DROP POLICY IF EXISTS "mock_questions: student select" ON public.mock_questions;

CREATE POLICY "mock_questions: student select"
  ON public.mock_questions
  FOR SELECT
  TO authenticated
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1
      FROM public.mock_tests t
      WHERE t.id = mock_questions.test_id
        AND lower(COALESCE(t.status, '')) IN ('published', 'launched', 'ready')
        AND (t.window_start IS NULL OR now() >= t.window_start)
        AND public.is_test_enrolled(t.id)
    )
  );

-- =====================================================================
-- 5. Lock down public.study_materials RLS (drop permissive authenticated select)
-- =====================================================================
DROP POLICY IF EXISTS "materials: authenticated select" ON public.study_materials;

-- =====================================================================
-- 6. Lock down public.site_content RLS (sanitized catalog served via /api/public/bootstrap)
-- =====================================================================
DROP POLICY IF EXISTS "site_content: public read" ON public.site_content;

-- =====================================================================
-- 7. Revoke direct anon/authenticated SELECT on courses.online_class_link
-- =====================================================================
REVOKE SELECT ON public.courses FROM anon, authenticated;
GRANT SELECT (
  id, name, category, sub_category, board, class_level, description,
  syllabus_highlights, price, instalment_available, first_instalment,
  faculty_id, batch_name, batch_size, seats_available, waiting_list_count,
  duration, start_date, schedule, status, featured, mode, monthly_fee,
  material_delivery, faculty_name, bundled_material_ids, bundled_test_ids,
  is_package_bundle
) ON public.courses TO anon, authenticated;

-- =====================================================================
-- 8. Lock down public.mock_attempts RLS (prevent direct score/rank/submission forgery)
-- =====================================================================
DROP POLICY IF EXISTS "mock_attempts: own insert" ON public.mock_attempts;
CREATE POLICY "mock_attempts: own insert"
  ON public.mock_attempts
  FOR INSERT
  TO authenticated
  WITH CHECK (
    student_id = (SELECT auth.uid())
    AND submitted_at IS NULL
    AND score IS NULL
    AND correct_count IS NULL
    AND wrong_count IS NULL
    AND unattempted_count IS NULL
    AND accuracy IS NULL
    AND rank IS NULL
  );

DROP POLICY IF EXISTS "mock_attempts: own update" ON public.mock_attempts;
CREATE POLICY "mock_attempts: own update"
  ON public.mock_attempts
  FOR UPDATE
  TO authenticated
  USING (
    student_id = (SELECT auth.uid())
    AND submitted_at IS NULL
  )
  WITH CHECK (
    student_id = (SELECT auth.uid())
    AND submitted_at IS NULL
  );

-- =====================================================================
-- 9. Lock down public.profiles RLS (prevent suspended users from self-reactivating)
-- =====================================================================
DROP POLICY IF EXISTS "profiles: update own or admin" ON public.profiles;
CREATE POLICY "profiles: update own or admin"
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (
    (id = (SELECT auth.uid())) OR public.is_admin()
  )
  WITH CHECK (
    public.is_admin()
    OR (
      id = (SELECT auth.uid())
      AND role = public.my_profile_role()
      AND status = public.my_profile_status()
    )
  );

-- =====================================================================
-- 10. Harden submit_mock_attempt RPC (enrollment, status, window, attempts, server time)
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

  -- Set trusted submission flag to satisfy guard trigger
  PERFORM set_config('cga.trusted_submit', 'true', true);

  SELECT * INTO v_test FROM public.mock_tests WHERE id = p_test_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Test not found'; END IF;

  -- Free Mock Tests are evaluated without saving results to the database
  IF NOT v_is_admin AND (
    lower(COALESCE(v_test.batch_name, '')) = 'free mock test'
    OR (v_test.series_id IS NULL AND v_test.course_id IS NULL)
  ) THEN
    RAISE EXCEPTION 'Free mock tests are evaluated without saving results.';
  END IF;

  -- Enforce published status, exam window, and enrollment for non-admin callers
  IF NOT v_is_admin THEN
    IF lower(COALESCE(v_test.status, '')) NOT IN ('published', 'launched', 'ready') THEN
      RAISE EXCEPTION 'Access denied: Test is not published.';
    END IF;

    IF v_test.window_start IS NOT NULL AND v_now < v_test.window_start THEN
      RAISE EXCEPTION 'Access denied: Test window has not started yet.';
    END IF;

    -- Allow a 5-minute submission grace period past window_end for auto-submit at deadline
    IF v_test.window_end IS NOT NULL AND v_now > (v_test.window_end + interval '5 minutes') THEN
      RAISE EXCEPTION 'Access denied: Test window has expired.';
    END IF;

    IF NOT public.is_test_enrolled(p_test_id) THEN
      RAISE EXCEPTION 'Access denied: You are not enrolled in this mock test.';
    END IF;
  END IF;

  v_max_attempts := GREATEST(1, COALESCE(v_test.attempts_allowed, 1));

  -- Always enforce max submitted attempts (even if an unsubmitted row exists)
  SELECT count(*) INTO v_submitted_count
    FROM public.mock_attempts
   WHERE test_id = p_test_id AND student_id = v_student AND submitted_at IS NOT NULL;

  IF v_submitted_count >= v_max_attempts THEN
    RAISE EXCEPTION 'Maximum attempts reached (% allowed).', v_max_attempts;
  END IF;

  -- Find active in-progress attempt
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

  -- Evaluate each question against mock_question_keys if present, otherwise against mock_tests.questions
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
        IF v_chosen_idx = v_q.correct_option THEN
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
        IF v_chosen_idx = (v_q_json ->> 'correctOptionIndex')::int THEN
          v_correct := v_correct + 1;
        ELSE
          v_wrong := v_wrong + 1;
        END IF;
      END IF;
    END LOOP;
  END IF;

  -- Server score calculation
  v_score := GREATEST(0, (v_correct * COALESCE(v_test.marks_per_question, 1)) - (v_wrong * COALESCE(v_test.negative_marking, 0)));
  IF (v_correct + v_wrong) > 0 THEN
    v_accuracy := round((v_correct::numeric / (v_correct + v_wrong)) * 100, 1);
  ELSE
    v_accuracy := 0;
  END IF;

  -- Authoritative server-calculated elapsed time (clamped to [1, duration_secs])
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

  -- Synchronize into test_attempts as well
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
-- 11. Fix Supabase Performance Advisor lints (initplan, duplicate policies & indexes, missing FK indexes)
-- =====================================================================

-- 11a. Drop duplicate indexes
DROP INDEX IF EXISTS public.idx_mock_questions_test_pos;
DROP INDEX IF EXISTS public.idx_payment_requests_ref_code;
DROP INDEX IF EXISTS public.idx_series_enr_student_series;

-- 11b. Drop redundant announcements SELECT policy
DROP POLICY IF EXISTS "announcements: read" ON public.announcements;

-- 11c. Fix auth_rls_initplan warnings (wrap auth.uid() in (SELECT auth.uid()))
DROP POLICY IF EXISTS "payment_requests: student select own" ON public.payment_requests;
CREATE POLICY "payment_requests: student select own"
  ON public.payment_requests
  FOR SELECT
  TO authenticated
  USING ((student_id = (SELECT auth.uid())) OR public.is_admin());

DROP POLICY IF EXISTS "payment_requests: student insert own awaiting" ON public.payment_requests;
CREATE POLICY "payment_requests: student insert own awaiting"
  ON public.payment_requests
  FOR INSERT
  TO authenticated
  WITH CHECK (
    student_id = (SELECT auth.uid())
    AND status = 'awaiting_payment'
    AND reviewed_by IS NULL
    AND reviewed_at IS NULL
    AND amount_received IS NULL
  );

DROP POLICY IF EXISTS "material_access: own select" ON public.material_access;
CREATE POLICY "material_access: own select"
  ON public.material_access
  FOR SELECT
  TO authenticated
  USING (student_id = (SELECT auth.uid()) OR public.is_admin());

DROP POLICY IF EXISTS "account_deletion_requests: student read own" ON public.account_deletion_requests;
CREATE POLICY "account_deletion_requests: student read own"
  ON public.account_deletion_requests
  FOR SELECT
  TO authenticated
  USING (student_id = (SELECT auth.uid()) OR public.is_admin());

DROP POLICY IF EXISTS "account_deletion_requests: student insert own" ON public.account_deletion_requests;
CREATE POLICY "account_deletion_requests: student insert own"
  ON public.account_deletion_requests
  FOR INSERT
  TO authenticated
  WITH CHECK (student_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "mock_question_groups_admin_all" ON public.mock_question_groups;
CREATE POLICY "mock_question_groups_admin_all"
  ON public.mock_question_groups
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "mock_question_groups_student_select" ON public.mock_question_groups;
CREATE POLICY "mock_question_groups_student_select"
  ON public.mock_question_groups
  FOR SELECT
  TO authenticated
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1
      FROM public.mock_tests t
      WHERE t.id = mock_question_groups.test_id
        AND lower(COALESCE(t.status, '')) IN ('published', 'launched', 'ready')
        AND (t.window_start IS NULL OR now() >= t.window_start)
        AND public.is_test_enrolled(t.id)
    )
  );

-- 11d. Add covering indexes for unindexed foreign keys
CREATE INDEX IF NOT EXISTS idx_courses_faculty_id ON public.courses (faculty_id);
CREATE INDEX IF NOT EXISTS idx_fee_payments_course_id ON public.fee_payments (course_id);
CREATE INDEX IF NOT EXISTS idx_fee_payments_payment_request_id ON public.fee_payments (payment_request_id);
CREATE INDEX IF NOT EXISTS idx_material_access_payment_request_id ON public.material_access (payment_request_id);
CREATE INDEX IF NOT EXISTS idx_mock_launch_log_test_id ON public.mock_launch_log (test_id);
CREATE INDEX IF NOT EXISTS idx_mock_launch_log_admin_id ON public.mock_launch_log (admin_id);
CREATE INDEX IF NOT EXISTS idx_mock_question_groups_test_id ON public.mock_question_groups (test_id);
CREATE INDEX IF NOT EXISTS idx_mock_question_papers_test_id ON public.mock_question_papers (test_id);
CREATE INDEX IF NOT EXISTS idx_mock_question_papers_created_by ON public.mock_question_papers (created_by);
CREATE INDEX IF NOT EXISTS idx_mock_questions_group_id ON public.mock_questions (group_id);
CREATE INDEX IF NOT EXISTS idx_mock_tests_course_id ON public.mock_tests (course_id);
CREATE INDEX IF NOT EXISTS idx_payment_audit_log_actor_id ON public.payment_audit_log (actor_id);
CREATE INDEX IF NOT EXISTS idx_payment_requests_reviewed_by ON public.payment_requests (reviewed_by);
CREATE INDEX IF NOT EXISTS idx_series_enrollments_payment_id ON public.series_enrollments (payment_id);
CREATE INDEX IF NOT EXISTS idx_series_enrollments_series_id ON public.series_enrollments (series_id);
CREATE INDEX IF NOT EXISTS idx_study_materials_course_id ON public.study_materials (course_id);
CREATE INDEX IF NOT EXISTS idx_waiting_list_course_id ON public.waiting_list (course_id);
CREATE INDEX IF NOT EXISTS idx_access_allowlist_added_by ON public.access_allowlist (added_by);
CREATE INDEX IF NOT EXISTS idx_account_deletion_requests_processed_by ON public.account_deletion_requests (processed_by);
CREATE INDEX IF NOT EXISTS idx_payment_settings_updated_by ON public.payment_settings (updated_by);

-- =====================================================================
-- 12. Persistent one-time exam timer grace flag on mock_attempts
-- =====================================================================
ALTER TABLE public.mock_attempts
  ADD COLUMN IF NOT EXISTS grace_used boolean NOT NULL DEFAULT false;

-- =====================================================================
-- 13. Fix cga_direct_approve_fee_payment RPC (idempotent, authoritative fee, text[] bundles)
-- =====================================================================
CREATE OR REPLACE FUNCTION public.cga_direct_approve_fee_payment(
  p_payment_id text,
  p_reviewed_by text DEFAULT 'CGA Administrator'::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_pay public.fee_payments%rowtype;
  v_item_id text;
  v_is_series boolean;
  v_is_material boolean;
  v_validity interval;
  v_bundled_id text;
  v_bundled_tests text[];
  v_course_price numeric := 0;
  v_existing_paid numeric := 0;
  v_existing_total numeric := 0;
  v_auth_total numeric := 0;
  v_new_paid numeric := 0;
  v_new_due numeric := 0;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: Only academy administrators can approve payments.';
  END IF;

  SELECT * INTO v_pay
  FROM public.fee_payments
  WHERE id::text = p_payment_id
     OR receipt_no = p_payment_id
     OR payment_request_id::text = p_payment_id
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Payment record not found.');
  END IF;

  -- Idempotency guard: prevent double-crediting paid_amount if already approved
  IF v_pay.status IN ('Verified', 'Paid', 'Approved') THEN
    RETURN jsonb_build_object('success', true, 'alreadyApproved', true, 'message', 'Payment was already verified.');
  END IF;

  UPDATE public.fee_payments
  SET status = 'Verified',
      reviewed_by = p_reviewed_by,
      reviewed_at = now()
  WHERE id = v_pay.id;

  IF v_pay.payment_request_id IS NOT NULL THEN
    UPDATE public.payment_requests
    SET status = 'approved',
        reviewed_at = now()
    WHERE id = v_pay.payment_request_id;
  END IF;

  v_item_id := COALESCE(v_pay.item_id, v_pay.course_id);
  v_is_series := (
    v_pay.item_type = 'mock_series'
    OR v_item_id LIKE 'series-%'
    OR EXISTS (SELECT 1 FROM public.mock_series WHERE id = v_item_id)
  );
  v_is_material := (
    NOT v_is_series AND (
      v_pay.item_type = 'material'
      OR v_item_id LIKE 'mat-%'
      OR EXISTS (SELECT 1 FROM public.study_materials WHERE id = v_item_id)
    )
  );

  IF v_is_series AND v_item_id IS NOT NULL THEN
    IF v_item_id = 'series-current-affairs' THEN
      v_validity := CASE WHEN COALESCE(v_pay.amount, 0) >= 400 THEN interval '365 days' ELSE interval '30 days' END;
    ELSE
      v_validity := interval '6 months';
    END IF;

    INSERT INTO public.series_enrollments (student_id, series_id, payment_id, enrolled_at, access_valid_until)
    VALUES (v_pay.student_id, v_item_id, v_pay.id, now(), now() + v_validity)
    ON CONFLICT (student_id, series_id) DO UPDATE SET
      access_valid_until = GREATEST(COALESCE(public.series_enrollments.access_valid_until, now()), now() + v_validity);

  ELSIF v_is_material AND v_item_id IS NOT NULL THEN
    INSERT INTO public.material_access (student_id, material_id, granted_via, payment_request_id, granted_at)
    VALUES (v_pay.student_id, v_item_id, 'purchase', v_pay.payment_request_id, now())
    ON CONFLICT (student_id, material_id) DO NOTHING;

  ELSIF v_item_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.courses WHERE id = v_item_id) THEN
    SELECT COALESCE(price, 0), bundled_test_ids
      INTO v_course_price, v_bundled_tests
      FROM public.courses
     WHERE id = v_item_id;

    SELECT COALESCE(paid_amount, 0), COALESCE(total_fee, 0)
      INTO v_existing_paid, v_existing_total
      FROM public.enrollments
     WHERE student_id = v_pay.student_id AND course_id = v_item_id;

    v_auth_total := GREATEST(v_course_price, v_existing_total, COALESCE(v_pay.amount, 0));
    v_new_paid := COALESCE(v_existing_paid, 0) + GREATEST(0, COALESCE(v_pay.amount, 0));
    v_new_due := GREATEST(0, v_auth_total - v_new_paid);

    INSERT INTO public.enrollments (student_id, course_id, progress, total_fee, paid_amount, due_amount, access_valid_until)
    VALUES (v_pay.student_id, v_item_id, 0, v_auth_total, v_new_paid, v_new_due, now() + interval '6 months')
    ON CONFLICT (student_id, course_id) DO UPDATE SET
      total_fee = GREATEST(public.enrollments.total_fee, EXCLUDED.total_fee),
      paid_amount = EXCLUDED.paid_amount,
      due_amount = EXCLUDED.due_amount,
      access_valid_until = GREATEST(COALESCE(public.enrollments.access_valid_until, now()), now() + interval '6 months');

    -- Auto-unlock any bundled mock test series (courses.bundled_test_ids is text[])
    IF v_bundled_tests IS NOT NULL AND array_length(v_bundled_tests, 1) > 0 THEN
      FOREACH v_bundled_id IN ARRAY v_bundled_tests
      LOOP
        IF EXISTS (SELECT 1 FROM public.mock_series WHERE id = v_bundled_id) THEN
          INSERT INTO public.series_enrollments (student_id, series_id, payment_id, enrolled_at, access_valid_until)
          VALUES (v_pay.student_id, v_bundled_id, v_pay.id, now(), now() + interval '6 months')
          ON CONFLICT (student_id, series_id) DO NOTHING;
        END IF;
      END LOOP;
    END IF;
  END IF;

  RETURN jsonb_build_object('success', true, 'message', 'Payment verified and enrollment granted.');
END $function$;
