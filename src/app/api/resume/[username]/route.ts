import { NextResponse } from 'next/server';
import prisma from '@/lib/db';

export const dynamic = 'force-dynamic';

const MIME_EXTENSIONS: Record<string, string> = {
  'application/pdf': 'pdf',
  'application/msword': 'doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
};

const INLINE_SAFE_MIMES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
]);

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ username: string }> }
) {
  try {
    const { username } = await params;
    const slug = username?.toLowerCase().trim();

    if (!slug) {
      return NextResponse.json({ error: 'Username is required.' }, { status: 400 });
    }

    const profile = await prisma.profile.findUnique({
      where: { username: slug },
      select: { resumeUrl: true, username: true },
    });

    const resumeUrl = profile?.resumeUrl?.trim();
    if (!resumeUrl) {
      return NextResponse.json({ error: 'Resume not found.' }, { status: 404 });
    }

    if (resumeUrl.startsWith('http://') || resumeUrl.startsWith('https://')) {
      return NextResponse.redirect(resumeUrl, 302);
    }

    if (resumeUrl.startsWith('data:')) {
      const match = resumeUrl.match(/^data:([^;,]+)?(;base64)?,([\s\S]*)$/);
      if (!match) {
        return NextResponse.json({ error: 'Invalid resume data.' }, { status: 422 });
      }

      const rawMime = (match[1] || 'application/octet-stream').toLowerCase().trim();
      const isBase64 = Boolean(match[2]);
      const payload = match[3];

      const buffer = isBase64
        ? Buffer.from(payload, 'base64')
        : Buffer.from(decodeURIComponent(payload), 'utf-8');

      const safeFilenameBase = (profile?.username || slug).replace(/[^a-zA-Z0-9._-]/g, '_');
      const isSafeInline = INLINE_SAFE_MIMES.has(rawMime);
      const isKnownDoc = rawMime in MIME_EXTENSIONS;
      const ext = MIME_EXTENSIONS[rawMime] || 'bin';
      const contentType = isKnownDoc ? rawMime : 'application/octet-stream';
      const disposition = isSafeInline ? 'inline' : 'attachment';

      return new NextResponse(new Uint8Array(buffer), {
        status: 200,
        headers: {
          'Content-Type': contentType,
          'Content-Disposition': `${disposition}; filename="${safeFilenameBase}-resume.${ext}"`,
          'Content-Length': String(buffer.length),
          'Cache-Control': 'public, max-age=300',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }

    return NextResponse.json({ error: 'Unsupported resume URL format.' }, { status: 400 });
  } catch (error) {
    console.error('API Resume Error:', error);
    return NextResponse.json({ error: 'Failed to load resume.' }, { status: 500 });
  }
}
