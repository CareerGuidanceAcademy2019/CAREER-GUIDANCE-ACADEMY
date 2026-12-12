import { NextResponse } from 'next/server';

const MEDIA_BUCKET = 'media';
const SAFE_SEGMENT = /^[a-zA-Z0-9._-]+$/;
const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/webp',
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/gif',
  'image/avif',
]);

/**
 * Vercel Edge-Cached Media Proxy (/api/media/[...path])
 *
 * Serves public images stored in Supabase's `media` Storage bucket through
 * Vercel's Global Edge CDN with a 1-year immutable cache header.
 *
 * - Uploads still live in Supabase File Storage (1 GB quota).
 * - Repeat downloads/views are served from Vercel Edge CDN with 0 bytes of
 *   Supabase Storage Egress and without consuming Vercel Image Optimization quota.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ path: string[] }> }
) {
  try {
    const { path: segments } = await context.params;
    if (!Array.isArray(segments) || segments.length === 0 || segments.length > 6) {
      return NextResponse.json({ error: 'Invalid media path.' }, { status: 400 });
    }

    const cleanSegments: string[] = [];
    for (const raw of segments) {
      const seg = decodeURIComponent(raw || '').trim();
      if (!seg || seg === '.' || seg === '..' || !SAFE_SEGMENT.test(seg)) {
        return NextResponse.json({ error: 'Invalid media path segment.' }, { status: 400 });
      }
      cleanSegments.push(encodeURIComponent(seg));
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (!supabaseUrl) {
      return NextResponse.json({ error: 'Storage origin not configured.' }, { status: 500 });
    }

    const objectPath = cleanSegments.join('/');
    const upstreamUrl = `${supabaseUrl.replace(/\/+$/, '')}/storage/v1/object/public/${MEDIA_BUCKET}/${objectPath}`;

    const upstream = await fetch(upstreamUrl, {
      // Allow Next/Vercel fetch cache to keep immutable media assets warm
      next: { revalidate: 86400 },
    });

    if (!upstream.ok || !upstream.body) {
      return NextResponse.json(
        { error: 'Media asset not found.' },
        {
          status: upstream.status === 404 ? 404 : 502,
          headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300' },
        }
      );
    }

    const rawContentType = (upstream.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!ALLOWED_IMAGE_MIME_TYPES.has(rawContentType)) {
      return NextResponse.json(
        { error: 'Unsupported media type.' },
        {
          status: 415,
          headers: { 'Cache-Control': 'public, s-maxage=60' },
        }
      );
    }
    const contentType = rawContentType;
    const etag = upstream.headers.get('etag');
    const contentLength = upstream.headers.get('content-length');

    const headers = new Headers({
      'Content-Type': contentType,
      'Cache-Control': 'public, max-age=31536000, s-maxage=31536000, stale-while-revalidate=86400, immutable',
      'CDN-Cache-Control': 'public, s-maxage=31536000, immutable',
      'Vercel-CDN-Cache-Control': 'public, s-maxage=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
    });
    if (etag) headers.set('ETag', etag);
    if (contentLength) headers.set('Content-Length', contentLength);

    return new NextResponse(upstream.body, {
      status: 200,
      headers,
    });
  } catch {
    return NextResponse.json({ error: 'Failed to load media asset.' }, { status: 500 });
  }
}
