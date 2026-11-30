import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { sendSms } from '@/lib/smsGateway';
import { logApplicationError, recordAudit } from '@/lib/activityLog';
import {
  buildExpiredBundleMessage,
  buildExpiredBundlePreview,
  type ExpiredBundleLanguage,
} from '@/lib/expiredBundleSms';
import { formatFullPhone } from '@/lib/phoneNumber';

export const dynamic = 'force-dynamic';

export async function GET() {
  const session = await getServerSession(authOptions);
  if (session?.user?.role !== 'ADMIN') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const now = new Date();
  const expired = await prisma.business.findMany({
    where: { bundleExpiresAt: { lt: now } },
    select: {
      id: true,
      name: true,
      phone: true,
      owner: { select: { id: true, name: true, phone: true } },
    },
    orderBy: { bundleExpiresAt: 'desc' },
  });

  const withPhone = expired.filter(
    (business) =>
      Boolean(business.owner.phone?.trim() || business.phone?.trim()),
  );

  return NextResponse.json({
    totalExpired: expired.length,
    notifiableCount: withPhone.length,
    previewSw: buildExpiredBundlePreview('sw'),
    previewEn: buildExpiredBundlePreview('en'),
  });
}

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (session?.user?.role !== 'ADMIN') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    language?: ExpiredBundleLanguage;
  };
  const language: ExpiredBundleLanguage =
    body.language === 'en' ? 'en' : 'sw';

  const now = new Date();
  const expired = await prisma.business.findMany({
    where: { bundleExpiresAt: { lt: now } },
    select: {
      id: true,
      name: true,
      phone: true,
      owner: { select: { id: true, name: true, phone: true } },
    },
  });

  const recipients = new Map<
    string,
    {
      businessId: string;
      businessName: string;
      recipientId: string | null;
      recipientName: string;
      phone: string;
    }
  >();

  for (const business of expired) {
    const rawPhone =
      business.owner.phone?.trim() || business.phone?.trim() || '';
    if (!rawPhone) continue;
    const phone = formatFullPhone(rawPhone) || rawPhone.replace(/\D/g, '');
    if (!phone || recipients.has(phone)) continue;
    recipients.set(phone, {
      businessId: business.id,
      businessName: business.name,
      recipientId: business.owner.id,
      recipientName: business.owner.name || business.name,
      phone,
    });
  }

  if (recipients.size === 0) {
    return NextResponse.json(
      {
        error: 'No expired businesses with phone numbers to notify.',
        sentCount: 0,
        failedCount: 0,
        skippedCount: expired.length,
        preview: buildExpiredBundlePreview(language),
      },
      { status: 400 },
    );
  }

  let sentCount = 0;
  let failedCount = 0;
  const results: Array<{
    businessId: string;
    name: string;
    phone: string;
    success: boolean;
    error?: string;
  }> = [];

  for (const recipient of recipients.values()) {
    const message = buildExpiredBundleMessage(
      recipient.businessName,
      language,
    );
    try {
      const result = await sendSms(recipient.phone, message);
      await prisma.smsMessage.create({
        data: {
          recipientId: recipient.recipientId,
          sentById: session.user.id,
          recipientName: recipient.recipientName,
          phone: recipient.phone,
          message,
          status: result.success ? 'SENT' : 'FAILED',
          errorMessage: result.error || null,
          gatewaySenderId: result.senderIdUsed || null,
          creditsRemaining: result.creditsRemaining ?? null,
        },
      });
      if (result.success) sentCount += 1;
      else failedCount += 1;
      results.push({
        businessId: recipient.businessId,
        name: recipient.businessName,
        phone: recipient.phone,
        success: result.success,
        error: result.error,
      });
      if (!result.success) {
        await logApplicationError({
          message: result.error || 'Expired bundle SMS failed',
          route: '/api/businesses/notify-expired',
          method: 'POST',
          statusCode: 502,
          metadata: { businessId: recipient.businessId },
        });
      }
    } catch (error) {
      failedCount += 1;
      results.push({
        businessId: recipient.businessId,
        name: recipient.businessName,
        phone: recipient.phone,
        success: false,
        error:
          error instanceof Error ? error.message : 'Unable to send SMS',
      });
    }
  }

  await recordAudit({
    actorId: session.user.id,
    action: 'EXPIRED_BUNDLE_SMS_BATCH',
    entityType: 'Business',
    entityId: 'batch',
    description: `Sent expired-bundle SMS to ${sentCount} owners (${failedCount} failed)`,
    metadata: { language, sentCount, failedCount, total: recipients.size },
    request,
  });

  return NextResponse.json({
    success: failedCount === 0,
    sentCount,
    failedCount,
    skippedCount: expired.length - recipients.size,
    preview: buildExpiredBundlePreview(language),
    results,
  });
}
