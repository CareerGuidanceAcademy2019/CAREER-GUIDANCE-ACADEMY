-- 0029_rpc_hardening.sql
CREATE OR REPLACE FUNCTION public.enrol_in_series(p_series_id text, p_payment_mode text DEFAULT 'UPI'::text, p_payment_ref text DEFAULT NULL::text, p_student_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_student uuid := coalesce(p_student_id, (select auth.uid()));
  v_series public.mock_series%rowtype;
  v_profile public.profiles%rowtype;
  v_receipt text;
  v_pay public.fee_payments%rowtype;
  v_enr public.series_enrollments%rowtype;
begin
  if (select auth.uid()) is null then raise exception 'Not authenticated'; end if;
  if v_student <> (select auth.uid()) and not public.is_admin() then raise exception 'Not allowed'; end if;

  select * into v_profile from public.profiles where id = v_student;
  if not found or v_profile.status <> 'Active' then raise exception 'Student account is not active'; end if;

  select * into v_series from public.mock_series where id = p_series_id;
  if not found then raise exception 'Mock Test Series not found'; end if;

  -- Paid series can only be enrolled by an admin (after verified payment)
  if coalesce(v_series.price, 0) > 0 and not public.is_admin() then
    raise exception 'Paid series enrolment requires payment verification by an administrator.';
  end if;

  if exists (select 1 from public.series_enrollments where student_id = v_student and series_id = p_series_id) then
    raise exception 'You are already enrolled in this test series.';
  end if;

  v_receipt := 'CGA/' || to_char(now(), 'YYYY') || '/REC-' || lpad(nextval('public.receipt_seq')::text, 5, '0');

  -- Record fee payment in institute ledger
  insert into public.fee_payments (
    receipt_no, student_id, course_id, amount, payment_mode, payment_type, remarks
  ) values (
    v_receipt, v_student, p_series_id, v_series.price, p_payment_mode, 'Full Payment',
    'Enrolment for ' || v_series.name || ' (' || v_series.batch_label || '). Ref: ' || coalesce(p_payment_ref, 'N/A')
  ) returning * into v_pay;

  -- Create series enrollment record
  insert into public.series_enrollments (student_id, series_id, payment_id)
  values (v_student, p_series_id, v_pay.id)
  returning * into v_enr;

  return jsonb_build_object(
    'success', true,
    'enrollmentId', v_enr.id,
    'seriesId', v_series.id,
    'seriesName', v_series.name,
    'receiptNo', v_pay.receipt_no,
    'amount', v_pay.amount,
    'paymentMode', v_pay.payment_mode,
    'date', v_pay.date
  );
end $function$
;

CREATE OR REPLACE FUNCTION public.recalculate_test_attempts(p_test_id text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_test public.mock_tests%rowtype;
  v_att record;
  v_q record;
  v_q_json jsonb;
  v_chosen jsonb;
  v_chosen_idx int;
  v_correct int;
  v_wrong int;
  v_unattempted int;
  v_score numeric;
  v_accuracy numeric;
  v_idx int;
  v_alt_id text;
  v_updated_count int := 0;
  v_canonical_answers jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' and not public.is_admin() then
    raise exception 'Unauthorized';
  end if;
  perform set_config('cga.trusted_submit', 'true', true);

  select * into v_test from public.mock_tests where id = p_test_id;
  if not found then return 0; end if;

  -- Recalculate all submitted mock_attempts for this test
  for v_att in (
    select * from public.mock_attempts
     where test_id = p_test_id and submitted_at is not null
  ) loop
    v_correct := 0;
    v_wrong := 0;
    v_unattempted := 0;
    v_canonical_answers := coalesce(v_att.answers, '{}'::jsonb);

    if exists (select 1 from public.mock_questions where test_id = p_test_id) then
      v_idx := 0;
      for v_q in (
        select q.id, q.position, k.correct_option
          from public.mock_questions q
          join public.mock_question_keys k on k.question_id = q.id
         where q.test_id = p_test_id
         order by q.position asc, q.id asc
      ) loop
        v_chosen := v_canonical_answers -> (v_q.id);
        if (v_chosen is null or jsonb_typeof(v_chosen) <> 'number')
           and v_test.questions is not null
           and jsonb_typeof(v_test.questions) = 'array'
           and v_idx < jsonb_array_length(v_test.questions) then
          v_alt_id := (v_test.questions -> v_idx) ->> 'id';
          if v_alt_id is not null then
            v_chosen := v_canonical_answers -> v_alt_id;
          end if;
        end if;

        if v_chosen is null or jsonb_typeof(v_chosen) <> 'number' then
          v_unattempted := v_unattempted + 1;
        else
          v_chosen_idx := (v_chosen #>> '{}')::int;
          v_canonical_answers := jsonb_set(v_canonical_answers, array[v_q.id], to_jsonb(v_chosen_idx), true);
          if v_chosen_idx < 0 then
            v_unattempted := v_unattempted + 1;
          elsif v_chosen_idx = v_q.correct_option then
            v_correct := v_correct + 1;
          else
            v_wrong := v_wrong + 1;
          end if;
        end if;
        v_idx := v_idx + 1;
      end loop;
    elsif v_test.questions is not null and jsonb_typeof(v_test.questions) = 'array' then
      for v_q_json in select * from jsonb_array_elements(v_test.questions) loop
        v_chosen := v_canonical_answers -> (v_q_json ->> 'id');
        if v_chosen is null or jsonb_typeof(v_chosen) <> 'number' then
          v_unattempted := v_unattempted + 1;
        else
          v_chosen_idx := (v_chosen #>> '{}')::int;
          if v_chosen_idx < 0 then
            v_unattempted := v_unattempted + 1;
          elsif v_chosen_idx = (v_q_json ->> 'correctOptionIndex')::int then
            v_correct := v_correct + 1;
          else
            v_wrong := v_wrong + 1;
          end if;
        end if;
      end loop;
    end if;

    v_score := greatest(0, (v_correct * coalesce(v_test.marks_per_question, 1)) - (v_wrong * coalesce(v_test.negative_marking, 0)));
    if (v_correct + v_wrong) > 0 then
      v_accuracy := round((v_correct::numeric / (v_correct + v_wrong)) * 100, 1);
    else
      v_accuracy := 0;
    end if;

    update public.mock_attempts
       set answers = v_canonical_answers,
           score = v_score,
           correct_count = v_correct,
           wrong_count = v_wrong,
           unattempted_count = v_unattempted,
           accuracy = v_accuracy
     where id = v_att.id;

    insert into public.test_attempts
      (id, test_id, student_id, score, total_marks, correct_count, wrong_count, unattempted_count,
       accuracy, time_taken_minutes, submitted_at, answers)
    values
      (v_att.id, p_test_id, v_att.student_id, v_score, coalesce(v_test.total_marks, 30), v_correct, v_wrong,
       v_unattempted, v_accuracy, greatest(1, round(coalesce(v_att.time_taken_seconds, 60)::numeric / 60)),
       v_att.submitted_at, v_canonical_answers)
    on conflict (id) do update set
      score = excluded.score,
      total_marks = excluded.total_marks,
      correct_count = excluded.correct_count,
      wrong_count = excluded.wrong_count,
      unattempted_count = excluded.unattempted_count,
      accuracy = excluded.accuracy,
      answers = excluded.answers;

    v_updated_count := v_updated_count + 1;
  end loop;

  return v_updated_count;
end;
$function$
;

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

  -- Fetch shared passage groups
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
end $function$
;

REVOKE EXECUTE ON FUNCTION public.recalculate_test_attempts(text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.enrol_in_series(text,text,text,uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_test_solutions(text) FROM PUBLIC, anon;
-- Legacy RPCs, unused by app (multi-attempt crash / bypass)
REVOKE EXECUTE ON FUNCTION public.get_test_questions(text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.save_attempt_progress(text,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.recalculate_test_attempts(text) TO service_role;

