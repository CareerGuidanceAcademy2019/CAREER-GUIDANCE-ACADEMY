import type { SupabaseClient } from '@supabase/supabase-js';

export const MEDIA_BUCKET = 'media';
const MEDIA_PUBLIC_PREFIX = `/storage/v1/object/public/${MEDIA_BUCKET}/`;
const EDGE_MEDIA_PREFIX = `/api/${MEDIA_BUCKET}/`;

/**
 * Converts a direct Supabase public `media` bucket URL into our Vercel Edge-cached
 * proxy path (`/api/media/...`) so repeat views consume 0 bytes of Supabase egress.
 */
export function toEdgeMediaUrl(value: unknown): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  const idx = trimmed.indexOf(MEDIA_PUBLIC_PREFIX);
  if (idx !== -1) {
    const rawPath = trimmed.slice(idx + MEDIA_PUBLIC_PREFIX.length).split('?')[0];
    if (rawPath) return `${EDGE_MEDIA_PREFIX}${rawPath}`;
  }
  return trimmed;
}

/**
 * Recursively rewrites any Supabase public `media` bucket URLs inside an object/array
 * to `/api/media/...` so existing DB records automatically benefit from Edge CDN caching.
 */
export function rewriteMediaUrlsDeep<T>(value: T): T {
  if (typeof value === 'string') {
    return (value.includes(MEDIA_PUBLIC_PREFIX) ? toEdgeMediaUrl(value) : value) as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => rewriteMediaUrlsDeep(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = rewriteMediaUrlsDeep(v);
    }
    return out as T;
  }
  return value;
}

const MIME_TO_EXT: Record<string, string> = {
  'image/webp': 'webp',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
  'image/avif': 'avif',
};

/**
 * Detects raster base64 data URLs (excludes tiny inline SVGs like data:image/svg+xml).
 */
export function isRasterDataUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  return /^data:image\/(webp|jpeg|jpg|png|gif|avif);base64,/i.test(value.trim());
}

/**
 * Uploads a base64 raster data URL to the public Supabase `media` bucket
 * with 1-year immutable CDN/browser caching, and returns its public URL.
 * If the input is already a normal URL or inline SVG, returns it unchanged.
 */
export async function uploadDataUrlToMedia(
  adminSupabase: SupabaseClient,
  dataUrl: string,
  folder: 'campus' | 'achievements' | 'payment-qr' | 'faculty' | 'misc',
  baseName: string
): Promise<string> {
  const trimmed = dataUrl.trim();
  if (!isRasterDataUrl(trimmed)) {
    return trimmed;
  }

  const match = trimmed.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) {
    return trimmed;
  }

  const mimeType = match[1].toLowerCase();
  const base64Payload = match[2];
  const ext = MIME_TO_EXT[mimeType] || 'webp';
  const buffer = Buffer.from(base64Payload, 'base64');

  const safeName = baseName
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 64);
  const objectPath = `${folder}/${safeName}-${Date.now()}.${ext}`;

  const { error } = await adminSupabase.storage
    .from(MEDIA_BUCKET)
    .upload(objectPath, buffer, {
      contentType: mimeType,
      cacheControl: '31536000',
      upsert: true,
    });

  if (error) {
    throw new Error(`Failed to upload image to media bucket (${objectPath}): ${error.message}`);
  }

  return `${EDGE_MEDIA_PREFIX}${objectPath}`;
}

/**
 * Deletes an object from the `media` bucket if the URL points to it
 * (supports both legacy direct Supabase URLs and `/api/media/...` proxy paths).
 */
export async function deleteMediaByPublicUrl(
  adminSupabase: SupabaseClient,
  url: unknown
): Promise<void> {
  if (typeof url !== 'string') return;
  let rawPath = '';
  const pubIdx = url.indexOf(MEDIA_PUBLIC_PREFIX);
  if (pubIdx !== -1) {
    rawPath = url.slice(pubIdx + MEDIA_PUBLIC_PREFIX.length).split('?')[0];
  } else if (url.startsWith(EDGE_MEDIA_PREFIX)) {
    rawPath = url.slice(EDGE_MEDIA_PREFIX.length).split('?')[0];
  } else {
    return;
  }
  if (!rawPath) return;
  await adminSupabase.storage.from(MEDIA_BUCKET).remove([decodeURIComponent(rawPath)]).catch(() => null);
}
