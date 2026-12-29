import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import prisma from '@/lib/db';
import { verifyJWT } from '@/lib/auth';
import { submitToIndexNow } from '@/lib/indexnow';
import { withTransactionSecurity } from '@/lib/security';

export const PUT = withTransactionSecurity(async (request: Request) => {
  console.log('[ONBOARDING] Incoming PUT request');
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('pertap_jwt')?.value;

    if (!token) {
      return NextResponse.json({ error: 'Not authenticated.' }, { status: 401 });
    }

    const tokenPayload = await verifyJWT(token);
    if (!tokenPayload) {
      return NextResponse.json({ error: 'Invalid token.' }, { status: 401 });
    }

    let jsonBody: any;
    try {
      jsonBody = await request.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
    }
    console.log('[ONBOARDING] Parsed body for userId:', tokenPayload.userId, JSON.stringify(jsonBody).slice(0, 200));

    const {
      name,
      username,
      tagline,
      bio,
      location,
      role,
      isOnline,
      avatar,
      socials,
      sharingSettings,
      completeOnboarding,
    } = jsonBody;
    const shouldMarkReady = completeOnboarding !== false;

    const existingProfile = await prisma.profile.findUnique({
      where: { userId: tokenPayload.userId }
    });

    if (!existingProfile) {
      return NextResponse.json({ error: 'Profile not found. Please log in again.' }, { status: 404 });
    }

    let updatedUsername = existingProfile.username;
    if (username !== undefined && username !== null) {
      const cleanUsername = username.toLowerCase().trim();
      if (!/^[a-z0-9_-]{3,20}$/.test(cleanUsername)) {
        return NextResponse.json({ error: 'Username must be 3-20 characters long and contain only lowercase letters, numbers, hyphens, or underscores.' }, { status: 400 });
      }
      const takenProfile = await prisma.profile.findFirst({
        where: {
          username: cleanUsername,
          userId: { not: tokenPayload.userId }
        }
      });
      if (takenProfile) {
        return NextResponse.json({ error: 'Username is already taken.' }, { status: 400 });
      }
      updatedUsername = cleanUsername;
    }

    // Map platforms to their proper default icons and colors if not specified
    const getPlatformMetadata = (platform: string) => {
      const lower = platform.toLowerCase();
      if (lower.includes('github')) {
        return { icon: 'github', color: '#24292e' };
      } else if (lower.includes('linkedin')) {
        return { icon: 'linkedin', color: '#0a66c2' };
      } else if (lower.includes('instagram')) {
        return { icon: 'instagram', color: '#e1306c' };
      } else if (lower.includes('facebook')) {
        return { icon: 'facebook', color: '#1877f2' };
      } else if (lower.includes('youtube')) {
        return { icon: 'youtube', color: '#ff0000' };
      } else if (lower.includes('whatsapp')) {
        return { icon: 'whatsapp', color: '#25d366' };
      } else {
        return { icon: 'globe', color: '#6366f1' };
      }
    };

    // Perform atomic update inside transaction
    const result = await prisma.$transaction(async (tx) => {
      // 1. Update Profile fields
      const updatedProfile = await tx.profile.update({
        where: { userId: tokenPayload.userId },
        data: {
          name: typeof name === 'string' && name.trim().length >= 2 ? name.trim() : undefined,
          username: updatedUsername,
          tagline: tagline !== undefined ? tagline : undefined,
          bio: bio !== undefined ? bio : undefined,
          location: location !== undefined ? location : undefined,
          isOnline: typeof isOnline === 'boolean' ? isOnline : undefined,
          avatar: avatar !== undefined ? avatar : undefined,
        }
      });

      if (typeof name === 'string' && name.trim().length >= 2) {
        await tx.user.update({
          where: { id: tokenPayload.userId },
          data: { name: name.trim() },
        });
      }

      if (typeof role === 'string' && role.trim().length > 0) {
        await tx.tag.deleteMany({
          where: { profileId: existingProfile.id, type: 'role' },
        });
        await tx.tag.create({
          data: {
            profileId: existingProfile.id,
            text: role.trim(),
            type: 'role',
          },
        });
      }

      // 1b. Mark profile as ready only when onboarding is explicitly completed
      if (shouldMarkReady) {
        await tx.user.update({
          where: { id: tokenPayload.userId },
          data: { profileReady: true }
        });
      }

      // 2. Re-create socials if provided
      if (socials && Array.isArray(socials)) {
        // Delete all old links
        await tx.socialLink.deleteMany({
          where: { profileId: existingProfile.id }
        });

        // Insert new ones
        if (socials.length > 0) {
          const linksData = socials
            .filter((s: any) => s.url && s.url.trim() !== '')
            .map((s: any) => {
              const meta = getPlatformMetadata(s.platform);
              return {
                profileId: existingProfile.id,
                platform: s.platform,
                handle: s.handle || 'Link',
                url: s.url,
                icon: s.icon || meta.icon,
                color: s.color || meta.color
              };
            });

          if (linksData.length > 0) {
            await tx.socialLink.createMany({
              data: linksData
            });
          }
        }
      }

      // 3. Update SharingSettings if provided
      let updatedSettings = null;
      if (sharingSettings) {
        updatedSettings = await tx.sharingSettings.upsert({
          where: { userId: tokenPayload.userId },
          create: {
            userId: tokenPayload.userId,
            shareName: sharingSettings.shareName ?? true,
            shareEmail: sharingSettings.shareEmail ?? true,
            sharePhone: sharingSettings.sharePhone ?? false,
            shareWhatsapp: sharingSettings.shareWhatsapp ?? true,
            shareLocation: sharingSettings.shareLocation ?? false
          },
          update: {
            shareName: sharingSettings.shareName !== undefined ? sharingSettings.shareName : undefined,
            shareEmail: sharingSettings.shareEmail !== undefined ? sharingSettings.shareEmail : undefined,
            sharePhone: sharingSettings.sharePhone !== undefined ? sharingSettings.sharePhone : undefined,
            shareWhatsapp: sharingSettings.shareWhatsapp !== undefined ? sharingSettings.shareWhatsapp : undefined,
            shareLocation: sharingSettings.shareLocation !== undefined ? sharingSettings.shareLocation : undefined
          }
        });
      }

      return { updatedProfile, updatedSettings };
    });

    console.log(`[ONBOARDING] Successfully committed onboarding details for userId=${tokenPayload.userId}`);

    // Trigger IndexNow submission in the background for the newly onboarded profile
    if (result.updatedProfile.isOnline) {
      submitToIndexNow([`/portfolio/${result.updatedProfile.username}`]).catch((err) => {
        console.error('[IndexNow] Onboarding background submission failed:', err);
      });
    }

    console.log('[ONBOARDING] Success response ready');
    return NextResponse.json({
      success: true,
      message: 'Onboarding settings committed successfully!',
      profile: result.updatedProfile,
      sharingSettings: result.updatedSettings
    });
  } catch (error: any) {
    console.error('[ONBOARDING] Onboarding API error:', error);
    return NextResponse.json({ error: 'Something went wrong during onboarding.' }, { status: 500 });
  }
});
