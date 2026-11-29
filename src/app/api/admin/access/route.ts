import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createAdminSupabase, requireActiveSession, requireAdmin } from '@/lib/supabase/server';
import { checkRateLimit, createRateLimitResponse, getClientIp, RATE_LIMIT_RULES } from '@/lib/rateLimit';
import { isEmail } from '@/lib/names';

export const DIRECTOR_EMAILS = [
  'angatsaha825@gmail.com',
  'careerguidanceacademy2019@gmail.com',
] as const;

export function isDirectorEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return DIRECTOR_EMAILS.includes(email.trim().toLowerCase() as (typeof DIRECTOR_EMAILS)[number]);
}

export function getDefaultDirectorName(email: string): string {
  const lower = email.trim().toLowerCase();
  if (lower === 'angatsaha825@gmail.com') return 'Angat Saha';
  if (lower === 'careerguidanceacademy2019@gmail.com') return 'S.Banik';
  return '';
}

export interface AdminAccountEntry {
  id: string;
  profileId: string | null;
  allowlistId: string | null;
  name: string;
  email: string;
  position: 'Director' | 'Office Help';
  isDirector: boolean;
  emailVerified: boolean;
  status: 'Active' | 'Pending Email Verification';
  createdAt: string;
}

/**
 * GET /api/admin/access
 * Lists all administrators (with Director vs Office Help position, edited names, and email verification status)
 * and pre-approved faculty allowlist entries.
 */
export async function GET(request: Request) {
  const adminId = await requireAdmin(request);
  if (!adminId) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  try {
    const admin = createAdminSupabase();
    const sessionInfo = await requireActiveSession(request);
    const callerEmail = (sessionInfo?.user?.email || '').trim().toLowerCase();
    const callerIsDirector = isDirectorEmail(callerEmail);

    const [{ data: adminProfiles }, { data: allowlistRows }, { data: authUsersData }] = await Promise.all([
      admin
        .from('profiles')
        .select('id, name, email, role, status, created_at')
        .eq('role', 'admin')
        .neq('status', 'Inactive')
        .order('created_at', { ascending: true }),
      admin
        .from('access_allowlist')
        .select('*')
        .order('created_at', { ascending: true }),
      admin.auth.admin.listUsers({ page: 1, perPage: 1000 }).catch(() => ({ data: { users: [] as any[] } })),
    ]);

    const authUserByEmail = new Map<string, any>();
    const authUserById = new Map<string, any>();
    for (const u of authUsersData?.users ?? []) {
      if (u.id) authUserById.set(u.id, u);
      if (u.email) authUserByEmail.set(u.email.trim().toLowerCase(), u);
    }

    const allowlistByEmail = new Map<string, any>();
    const facultyAllowlist: any[] = [];

    for (const row of allowlistRows ?? []) {
      const ident = String(row.identifier || '').trim().toLowerCase();
      if (row.role === 'faculty') {
        facultyAllowlist.push({
          id: row.id,
          identifier: row.identifier,
          role: 'faculty',
          note: row.note ?? '',
          createdAt: new Date(row.created_at).toLocaleString('en-IN', {
            dateStyle: 'medium',
            timeStyle: 'short',
          }),
        });
      } else if (row.role === 'admin' && ident.includes('@')) {
        allowlistByEmail.set(ident, row);
      }
    }

    const adminMap = new Map<string, AdminAccountEntry>();

    // 1. Always ensure the two Directors are present in the list
    for (const dirEmail of DIRECTOR_EMAILS) {
      const defaultName = getDefaultDirectorName(dirEmail);
      const allowRow = allowlistByEmail.get(dirEmail);
      const authU = authUserByEmail.get(dirEmail);
      adminMap.set(dirEmail, {
        id: authU?.id || allowRow?.id || `director-${dirEmail}`,
        profileId: authU?.id || null,
        allowlistId: allowRow?.id || null,
        name: defaultName,
        email: callerIsDirector ? dirEmail : '',
        position: 'Director',
        isDirector: true,
        emailVerified: true,
        status: 'Active',
        createdAt: allowRow?.created_at
          ? new Date(allowRow.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })
          : 'Founder / Director',
      });
    }

    // 2. Merge from profiles table (where role = 'admin')
    for (const p of adminProfiles ?? []) {
      const email = String(p.email || '').trim().toLowerCase();
      if (!email) continue;
      const isDir = isDirectorEmail(email);
      const allowRow = allowlistByEmail.get(email);
      const authU = authUserById.get(p.id) || authUserByEmail.get(email);
      const isConfirmed = isDir || Boolean(authU?.email_confirmed_at);

      // Determine display name:
      // For Directors: if they edited their name in profile, use their profile name (normalize legacy 'S Banik' -> 'S.Banik'), else default to 'Angat Saha' / 'S.Banik'
      // For other admins: use their profile name
      let displayName = (p.name || '').trim();
      if (isDir) {
        const defName = getDefaultDirectorName(email);
        if (!displayName || displayName.toLowerCase() === email.split('@')[0]) {
          displayName = defName;
        } else if (email === 'careerguidanceacademy2019@gmail.com' && displayName === 'S Banik') {
          displayName = 'S.Banik';
        }
      } else if (!displayName) {
        displayName = authU?.user_metadata?.name || allowRow?.note || 'Administrator';
      }

      adminMap.set(email, {
        id: p.id,
        profileId: p.id,
        allowlistId: allowRow?.id || null,
        name: displayName,
        email: callerIsDirector ? email : '',
        position: isDir ? 'Director' : 'Office Help',
        isDirector: isDir,
        emailVerified: isConfirmed,
        status: isConfirmed && p.status === 'Active' ? 'Active' : 'Pending Email Verification',
        createdAt: p.created_at
          ? new Date(p.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })
          : '—',
      });
    }

    // 3. Also check if there are any auth users or allowlist entries for admin that haven't created a profile row yet
    for (const [email, allowRow] of allowlistByEmail.entries()) {
      if (adminMap.has(email)) continue;
      // Skip legacy generic office email if no auth user exists
      const authU = authUserByEmail.get(email);
      if (!authU && email === 'admissions@cgaudaipur.in') continue;

      const isDir = isDirectorEmail(email);
      const rawNote = String(allowRow.note || '').trim();
      const cleanNoteName = rawNote
        .replace(/^Approved Administrator\s*\((.*)\)$/i, '$1')
        .replace(/\(CGA Administrator\)/i, '')
        .trim();

      const displayName = isDir
        ? getDefaultDirectorName(email)
        : authU?.user_metadata?.name || cleanNoteName || 'Office Help Admin';

      const isConfirmed = isDir || Boolean(authU?.email_confirmed_at);

      adminMap.set(email, {
        id: authU?.id || allowRow.id,
        profileId: authU?.id || null,
        allowlistId: allowRow.id,
        name: displayName,
        email: callerIsDirector ? email : '',
        position: isDir ? 'Director' : 'Office Help',
        isDirector: isDir,
        emailVerified: isConfirmed,
        status: isConfirmed ? 'Active' : 'Pending Email Verification',
        createdAt: allowRow.created_at
          ? new Date(allowRow.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })
          : '—',
      });
    }

    // Sort: Directors first (Angat Saha, then S.Banik), then Office Help admins
    const admins = Array.from(adminMap.values()).sort((a, b) => {
      if (a.isDirector && !b.isDirector) return -1;
      if (!a.isDirector && b.isDirector) return 1;
      return a.name.localeCompare(b.name);
    });

    return NextResponse.json({
      success: true,
      callerIsDirector,
      admins,
      facultyAllowlist,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to load administrator access list.' },
      { status: 500 }
    );
  }
}

/**
 * POST /api/admin/access
 * Creates a new Administrator account (Office Help position) with Name, Email, and Password.
 * Triggers an Email Verification OTP mail to the new admin's email address.
 * After verifying the email by OTP on the Login page, the new user can log in as Admin.
 */
export async function POST(request: Request) {
  const adminId = await requireAdmin(request);
  if (!adminId) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const ip = getClientIp(request);
  const rateRes = await checkRateLimit(
    `admin_add_access_${adminId}_${ip}`,
    RATE_LIMIT_RULES.ADMIN_ACTION.limit,
    RATE_LIMIT_RULES.ADMIN_ACTION.windowSeconds
  );
  if (!rateRes.allowed) return createRateLimitResponse(rateRes);

  try {
    const body = await request.json().catch(() => null);
    if (!body) {
      return NextResponse.json({ error: 'Invalid request payload.' }, { status: 400 });
    }

    const name = String(body.name || '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '').trim();

    if (name.length < 2) {
      return NextResponse.json({ error: 'Please enter the administrator full name (minimum 2 characters).' }, { status: 400 });
    }
    if (!isEmail(email)) {
      return NextResponse.json({ error: 'Please enter a valid email address.' }, { status: 400 });
    }
    if (password.length < 8) {
      return NextResponse.json({ error: 'Password must be at least 8 characters long.' }, { status: 400 });
    }

    const admin = createAdminSupabase();

    // 1. Add to access_allowlist as 'admin' so handle_new_user trigger assigns role = 'admin' and status = 'Active'
    const { error: allowErr } = await admin
      .from('access_allowlist')
      .upsert(
        {
          identifier: email,
          role: 'admin',
          note: name,
          added_by: adminId,
        },
        { onConflict: 'identifier' }
      );

    if (allowErr) {
      return NextResponse.json({ error: allowErr.message || 'Could not update access allowlist.' }, { status: 400 });
    }

    // 2. Check if an auth user already exists with this email
    const { data: existingProfile } = await admin
      .from('profiles')
      .select('id, role, status')
      .ilike('email', email)
      .maybeSingle();

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    const supabaseAnonKey =
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

    const anonClient = createClient(supabaseUrl, supabaseAnonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    if (existingProfile?.id) {
      // Update existing user's role to admin, name, password, and require email verification if not confirmed
      await admin.auth.admin.updateUserById(existingProfile.id, {
        password,
        user_metadata: {
          account_type: 'admin',
          name,
          login_password: password,
        },
      });
      await admin
        .from('profiles')
        .update({
          role: 'admin',
          name,
          status: 'Active',
        })
        .eq('id', existingProfile.id);

      // Resend verification OTP if unconfirmed
      await anonClient.auth.resend({
        type: 'signup',
        email,
      }).catch(() => null);

      return NextResponse.json({
        success: true,
        message: `${name} has been granted Administrator (Office Help) access. If their email is not yet verified, an OTP verification email has been sent.`,
      });
    }

    // 3. Sign up new admin user via isolated anon client so Supabase dispatches the verification OTP email
    // without touching the current logged-in admin's browser session!
    const origin =
      request.headers.get('origin') ||
      process.env.NEXT_PUBLIC_SITE_URL ||
      'https://careerguidanceacademy.vercel.app';

    const { data: signUpData, error: signUpErr } = await anonClient.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: `${origin}/auth/callback`,
        data: {
          account_type: 'admin',
          name,
          login_password: password,
        },
      },
    });

    if (signUpErr) {
      return NextResponse.json(
        { error: signUpErr.message || 'Could not create administrator account.' },
        { status: 400 }
      );
    }

    if (signUpData?.user && signUpData.user.identities?.length === 0) {
      return NextResponse.json(
        { error: 'An account with this email address already exists.' },
        { status: 400 }
      );
    }

    // Ensure profile row has exact name, role = 'admin', status = 'Active'
    if (signUpData?.user?.id) {
      await admin
        .from('profiles')
        .upsert(
          {
            id: signUpData.user.id,
            role: 'admin',
            name,
            email,
            phone: '',
            status: 'Active',
          },
          { onConflict: 'id' }
        );
    }

    return NextResponse.json({
      success: true,
      needsOtpVerification: true,
      message: `Administrator account created for ${name}. A verification OTP has been sent to ${email}. Once they verify their email by OTP on the Login page, they can sign in as Admin.`,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Unexpected error creating administrator account.' },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/admin/access
 * Only the two Directors (angatsaha825@gmail.com and careerguidanceacademy2019@gmail.com)
 * have control to delete any verified admin details to disable the admin access of other admins.
 */
export async function DELETE(request: Request) {
  const adminId = await requireAdmin(request);
  if (!adminId) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  try {
    const sessionInfo = await requireActiveSession(request);
    const callerEmail = (sessionInfo?.user?.email || '').trim().toLowerCase();

    if (!isDirectorEmail(callerEmail)) {
      return NextResponse.json(
        { error: 'Only the Institute Directors (Angat Saha and S.Banik) are authorized to remove or disable administrator access.' },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(request.url);
    const targetProfileId = searchParams.get('profileId') || '';
    const targetAllowlistId = searchParams.get('allowlistId') || '';
    const targetEmail = (searchParams.get('email') || '').trim().toLowerCase();

    const admin = createAdminSupabase();

    // Prevent deleting either of the two Directors
    if (targetEmail && isDirectorEmail(targetEmail)) {
      return NextResponse.json(
        { error: 'Director accounts cannot be deleted or disabled.' },
        { status: 400 }
      );
    }

    let resolvedEmail = targetEmail;
    let resolvedProfileId = targetProfileId;

    if (resolvedProfileId) {
      const { data: prof } = await admin
        .from('profiles')
        .select('id, email, phone, role')
        .eq('id', resolvedProfileId)
        .maybeSingle();

      if (prof?.email && isDirectorEmail(prof.email)) {
        return NextResponse.json(
          { error: 'Director accounts cannot be deleted or disabled.' },
          { status: 400 }
        );
      }
      if (prof?.email) resolvedEmail = prof.email.trim().toLowerCase();
    }

    if (targetAllowlistId && !resolvedEmail) {
      const { data: alRow } = await admin
        .from('access_allowlist')
        .select('identifier, role')
        .eq('id', targetAllowlistId)
        .maybeSingle();
      if (alRow?.identifier && isDirectorEmail(alRow.identifier)) {
        return NextResponse.json(
          { error: 'Director accounts cannot be deleted or disabled.' },
          { status: 400 }
        );
      }
      if (alRow?.identifier && alRow.identifier.includes('@')) {
        resolvedEmail = alRow.identifier.trim().toLowerCase();
      }
    }

    // 1. Delete from access_allowlist
    if (targetAllowlistId) {
      await admin.from('access_allowlist').delete().eq('id', targetAllowlistId);
    }
    if (resolvedEmail) {
      await admin.from('access_allowlist').delete().ilike('identifier', resolvedEmail);
    }

    // 2. Disable / delete the admin profile & auth sessions so they lose admin access immediately
    if (!resolvedProfileId && resolvedEmail) {
      const { data: profByEmail } = await admin
        .from('profiles')
        .select('id')
        .ilike('email', resolvedEmail)
        .maybeSingle();
      if (profByEmail?.id) resolvedProfileId = profByEmail.id;
    }

    if (resolvedProfileId) {
      await admin
        .from('profiles')
        .update({ role: 'student', status: 'Inactive' })
        .eq('id', resolvedProfileId);

      // Delete the Auth user so they can no longer log in as admin
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(resolvedProfileId);
      if (isUuid) {
        await admin.auth.admin.deleteUser(resolvedProfileId).catch(() => null);
        try {
          await admin.from('profiles').delete().eq('id', resolvedProfileId);
        } catch {}
      }
    }

    return NextResponse.json({
      success: true,
      message: 'Administrator access disabled and details removed successfully.',
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Could not remove administrator access.' },
      { status: 500 }
    );
  }
}
