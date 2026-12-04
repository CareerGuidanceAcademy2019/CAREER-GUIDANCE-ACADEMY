import { NextResponse } from 'next/server';
import { createAdminSupabase, requireAdmin } from '@/lib/supabase/server';
import { checkRateLimit, createRateLimitResponse, getClientIp, RATE_LIMIT_RULES } from '@/lib/rateLimit';

export async function POST(request: Request) {
  const adminId = await requireAdmin(request);
  if (!adminId) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const ip = getClientIp(request);
  const rateRes = await checkRateLimit(
    `admin_setpw_${adminId}_${ip}`,
    RATE_LIMIT_RULES.ADMIN_ACTION.limit,
    RATE_LIMIT_RULES.ADMIN_ACTION.windowSeconds
  );
  if (!rateRes.allowed) return createRateLimitResponse(rateRes);

  try {
    const body = await request.json().catch(() => null);
    if (!body || !body.studentId || !body.password) {
      return NextResponse.json({ error: 'Student ID and password are required.' }, { status: 400 });
    }

    const { studentId, password } = body;
    const cleanPw = String(password).trim();
    if (cleanPw.length < 6) {
      return NextResponse.json({ error: 'Password must be at least 6 characters.' }, { status: 400 });
    }

    const admin = createAdminSupabase();

    // Verify target is strictly a student account (never allow modifying admin/faculty passwords via this endpoint)
    const { data: targetProfile, error: targetErr } = await admin
      .from('profiles')
      .select('id, role')
      .eq('id', studentId)
      .maybeSingle();

    if (targetErr || !targetProfile) {
      return NextResponse.json({ error: 'Student account not found.' }, { status: 404 });
    }
    if (targetProfile.role !== 'student') {
      return NextResponse.json(
        { error: 'Forbidden: Only student passwords can be updated from this endpoint.' },
        { status: 403 }
      );
    }

    // Update Auth user password without storing plaintext in user_metadata or profiles
    const { error: authErr } = await admin.auth.admin.updateUserById(studentId, {
      password: cleanPw,
    });

    if (authErr) {
      return NextResponse.json(
        { error: authErr.message || 'Could not update student auth password.' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      message: 'Student login password updated successfully.',
      password: cleanPw,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Server error setting student password.' }, { status: 500 });
  }
}
