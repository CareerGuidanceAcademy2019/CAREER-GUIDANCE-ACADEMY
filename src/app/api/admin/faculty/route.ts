import { NextResponse } from 'next/server';
import { createAdminSupabase, requireAdmin } from '@/lib/supabase/server';
import { checkRateLimit, createRateLimitResponse, getClientIp, RATE_LIMIT_RULES } from '@/lib/rateLimit';
import { uploadDataUrlToMedia, deleteMediaByPublicUrl, isRasterDataUrl } from '@/lib/mediaStorage';

/**
 * POST /api/admin/faculty — Admin-only create/update faculty member.
 * Automatically offloads uploaded raster base64 photos to Supabase `media` bucket
 * (served via Vercel Edge CDN `/api/media/...`) instead of storing base64 in Postgres.
 */
export async function POST(request: Request) {
  const adminId = await requireAdmin(request);
  if (!adminId) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const ip = getClientIp(request);
  const rateRes = await checkRateLimit(
    `admin_fac_save_${adminId}_${ip}`,
    RATE_LIMIT_RULES.ADMIN_ACTION.limit,
    RATE_LIMIT_RULES.ADMIN_ACTION.windowSeconds
  );
  if (!rateRes.allowed) return createRateLimitResponse(rateRes);

  const body = await request.json().catch(() => null);
  if (!body || !body.id || !body.name) {
    return NextResponse.json({ error: 'Faculty id and name are required.' }, { status: 400 });
  }

  const admin = createAdminSupabase();
  const id = String(body.id).trim();
  const incomingPhoto = typeof body.photo === 'string' ? body.photo.trim() : '';

  const { data: existing } = await admin
    .from('faculty')
    .select('photo, profile_id')
    .eq('id', id)
    .maybeSingle();

  let storedPhotoUrl = incomingPhoto;
  if (isRasterDataUrl(incomingPhoto)) {
    try {
      storedPhotoUrl = await uploadDataUrlToMedia(admin, incomingPhoto, 'faculty', id);
      if (existing?.photo && existing.photo !== storedPhotoUrl) {
        await deleteMediaByPublicUrl(admin, existing.photo);
      }
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : 'Failed to upload faculty photo.' },
        { status: 500 }
      );
    }
  }

  const { error } = await admin.from('faculty').upsert({
    id,
    name: String(body.name).trim(),
    designation: body.designation || null,
    subject: body.subject || '',
    qualification: body.qualification || '',
    experience: body.experience || '',
    photo: storedPhotoUrl,
    bio: body.bio || '',
    specialization_tags: Array.isArray(body.specializationTags) ? body.specializationTags : [],
    achievements: body.achievements || '',
    work_ability: body.workAbility || 'Online & Offline',
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  if (existing?.profile_id) {
    try {
      await admin
        .from('profiles')
        .update({
          name: String(body.name).trim(),
          qualification: body.qualification || '',
        })
        .eq('id', existing.profile_id);
    } catch {}
  }

  return NextResponse.json({ ok: true, photo: storedPhotoUrl });
}

export async function DELETE(request: Request) {
  const adminId = await requireAdmin(request);
  if (!adminId) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const ip = getClientIp(request);
  const rateRes = await checkRateLimit(
    `admin_fac_${adminId}_${ip}`,
    RATE_LIMIT_RULES.ADMIN_ACTION.limit,
    RATE_LIMIT_RULES.ADMIN_ACTION.windowSeconds
  );
  if (!rateRes.allowed) return createRateLimitResponse(rateRes);

  const id = new URL(request.url).searchParams.get('id') ?? '';
  if (!id) return NextResponse.json({ error: 'Faculty ID is required' }, { status: 400 });

  const admin = createAdminSupabase();

  // Find faculty member
  const { data: fac } = await admin
    .from('faculty')
    .select('id, name, profile_id, photo')
    .eq('id', id)
    .maybeSingle();

  if (!fac) {
    return NextResponse.json({ error: 'Faculty record not found' }, { status: 404 });
  }

  if (fac.photo) {
    await deleteMediaByPublicUrl(admin, fac.photo);
  }

  // Set any linked courses' faculty_id to null
  await admin.from('courses').update({ faculty_id: null }).eq('faculty_id', id);

  // Delete from faculty table
  const { error: delErr } = await admin.from('faculty').delete().eq('id', id);
  if (delErr) {
    return NextResponse.json({ error: delErr.message }, { status: 400 });
  }

  // If a profile_id was linked, clean up profile and auth user (unless superadmin)
  if (fac.profile_id) {
    const { data: prof } = await admin
      .from('profiles')
      .select('id, role, email, phone')
      .eq('id', fac.profile_id)
      .maybeSingle();

    if (prof && prof.role !== 'admin') {
      if (prof.email) await admin.from('access_allowlist').delete().eq('identifier', prof.email);
      if (prof.phone) await admin.from('access_allowlist').delete().eq('identifier', prof.phone);
      await admin.from('profiles').delete().eq('id', fac.profile_id);
      await admin.auth.admin.deleteUser(fac.profile_id).catch(() => null);
    }
  }

  return NextResponse.json({
    ok: true,
    message: `Faculty "${fac.name}" and associated records permanently deleted from database.`,
  });
}
