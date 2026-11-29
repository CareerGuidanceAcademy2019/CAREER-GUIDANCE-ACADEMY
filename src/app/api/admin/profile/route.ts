import { NextResponse } from 'next/server';
import { createAdminSupabase, requireActiveSession, requireAdmin } from '@/lib/supabase/server';

export async function POST(request: Request) {
  const adminId = await requireAdmin(request);
  if (!adminId) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  try {
    const body = await request.json().catch(() => null);
    const name = String(body?.name || '').trim();

    if (name.length < 2 || name.length > 120) {
      return NextResponse.json(
        { error: 'Please enter a valid display name (between 2 and 120 characters).' },
        { status: 400 }
      );
    }

    const sessionInfo = await requireActiveSession(request);
    const email = (sessionInfo?.user?.email || '').trim().toLowerCase();

    const admin = createAdminSupabase();

    // 1. Update auth user_metadata.name
    await admin.auth.admin.updateUserById(adminId, {
      user_metadata: {
        ...(sessionInfo?.user?.user_metadata || {}),
        name,
      },
    }).catch(() => null);

    // 2. Upsert/update profiles table row so the admin list immediately shows the new name
    const { data: existingProf } = await admin
      .from('profiles')
      .select('id')
      .eq('id', adminId)
      .maybeSingle();

    if (existingProf?.id) {
      const { error: updateErr } = await admin
        .from('profiles')
        .update({ name })
        .eq('id', adminId);
      if (updateErr) {
        return NextResponse.json({ error: updateErr.message || 'Could not update profile name.' }, { status: 400 });
      }
    } else if (email) {
      await admin
        .from('profiles')
        .upsert(
          {
            id: adminId,
            role: 'admin',
            name,
            email,
            phone: '',
            status: 'Active',
          },
          { onConflict: 'id' }
        );
    }

    // 3. Also update access_allowlist note if an entry exists for this admin's email
    if (email) {
      try {
        await admin
          .from('access_allowlist')
          .update({ note: name })
          .ilike('identifier', email)
          .eq('role', 'admin');
      } catch {}
    }

    return NextResponse.json({
      success: true,
      name,
      message: 'Your administrator display name has been updated.',
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to update administrator name.' },
      { status: 500 }
    );
  }
}
