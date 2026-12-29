import { NextRequest, NextResponse } from 'next/server';
import { DEFAULT_OG_IMAGE, getAllSeoMeta } from '@/lib/seo-service';

export const dynamic = 'force-dynamic';

const SAFE_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp']);

export async function GET(request: NextRequest) {
  try {
    const rawPath = request.nextUrl.searchParams.get('path') || '/';
    const normalized = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;
    const cleanPath = normalized.length > 1 ? normalized.replace(/\/+$/, '') : normalized;

    const map = await getAllSeoMeta();
    const ogImage = map[cleanPath]?.ogImage?.trim() || map['/']?.ogImage?.trim() || DEFAULT_OG_IMAGE;

    if (ogImage.startsWith('data:')) {
      const match = ogImage.match(/^data:([^;,]+)?(;base64)?,([\s\S]*)$/);
      if (!match) {
        return NextResponse.redirect(DEFAULT_OG_IMAGE, 302);
      }

      const rawMime = (match[1] || '').toLowerCase().trim();
      if (!SAFE_IMAGE_MIMES.has(rawMime)) {
        return NextResponse.redirect(DEFAULT_OG_IMAGE, 302);
      }

      const buffer = Buffer.from(match[3], 'base64');
      const contentType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;

      return new NextResponse(new Uint8Array(buffer), {
        status: 200,
        headers: {
          'Content-Type': contentType,
          'Content-Length': String(buffer.length),
          'Cache-Control': 'public, max-age=300, stale-while-revalidate=3600',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }

    if (ogImage.startsWith('http://') || ogImage.startsWith('https://')) {
      return NextResponse.redirect(ogImage, 302);
    }

    if (ogImage.startsWith('/')) {
      return NextResponse.redirect(`https://www.tapfolio.me${ogImage}`, 302);
    }

    return NextResponse.redirect(DEFAULT_OG_IMAGE, 302);
  } catch (error) {
    console.error('API OG Image Error:', error);
    return NextResponse.redirect(DEFAULT_OG_IMAGE, 302);
  }
}
