import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/db';
import { saveArticle, deleteArticle } from '@/lib/blog-service';
import { recordAuditLog } from '@/lib/audit';

export const dynamic = 'force-dynamic';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: rawId } = await params;
    const id = parseInt(rawId);

    if (isNaN(id)) {
      return NextResponse.json({ success: false, error: 'Invalid post ID' }, { status: 400 });
    }

    const post = await prisma.blogPost.findUnique({
      where: { id },
      include: {
        author: true,
        category: true,
        tags: {
          include: { tag: true },
        },
        revisions: {
          orderBy: { createdAt: 'desc' },
          take: 10,
        },
      },
    });

    if (!post) {
      return NextResponse.json({ success: false, error: 'Post not found' }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      post,
    });
  } catch (error: any) {
    console.error('Failed to get post detail:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Server error' },
      { status: 500 }
    );
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: rawId } = await params;
    const id = parseInt(rawId);

    if (isNaN(id)) {
      return NextResponse.json({ success: false, error: 'Invalid post ID' }, { status: 400 });
    }

    const body = await request.json();
    const post = await saveArticle({ ...body, id }, 'Tapfolio Admin');

    void recordAuditLog({
      action: 'BLOG_UPDATE_ARTICLE',
      module: 'content',
      targetType: 'BlogPost',
      targetId: post.id,
      after: { title: post.title, slug: post.slug, status: post.status },
      request,
    });

    return NextResponse.json({
      success: true,
      post,
      message: 'Article updated successfully',
    });
  } catch (error: any) {
    console.error('Failed to update article:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Server error' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: rawId } = await params;
    const id = parseInt(rawId);

    if (isNaN(id)) {
      return NextResponse.json({ success: false, error: 'Invalid post ID' }, { status: 400 });
    }

    const deleted = await deleteArticle(id);
    if (!deleted) {
      return NextResponse.json({ success: false, error: 'Article not found' }, { status: 404 });
    }

    void recordAuditLog({
      action: 'BLOG_DELETE_ARTICLE',
      module: 'content',
      targetType: 'BlogPost',
      targetId: id,
      after: { title: deleted.title, slug: deleted.slug },
      request,
    });

    return NextResponse.json({
      success: true,
      message: 'Article deleted successfully',
      post: deleted,
    });
  } catch (error: any) {
    console.error('Failed to delete article:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Server error' },
      { status: 500 }
    );
  }
}
