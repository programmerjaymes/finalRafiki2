import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

function clampPercent(value: number) {
  if (!Number.isFinite(value)) return null;
  if (value < 0 || value > 100) return null;
  return Math.round(value * 100) / 100;
}

export async function GET() {
  const session = await getServerSession(authOptions);
  if (session?.user?.role !== 'ADMIN') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const [settings] = await prisma.$queryRaw<
    Array<{ agentCommissionPercent: number | null; agentCommissionAmount: number | null }>
  >`
    SELECT "agentCommissionPercent", "agentCommissionAmount"
    FROM system_settings WHERE id = 'global' LIMIT 1
  `;

  return NextResponse.json({
    percent: settings?.agentCommissionPercent ?? 0,
    /** Legacy flat amount — kept for older dashboards; new flow uses percent. */
    amount: settings?.agentCommissionAmount ?? 0,
  });
}

export async function PUT(request: Request) {
  const session = await getServerSession(authOptions);
  if (session?.user?.role !== 'ADMIN') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const body = await request.json().catch(() => ({})) as { percent?: unknown; amount?: unknown };
  const percent = clampPercent(Number(body.percent ?? body.amount));
  if (percent === null) {
    return NextResponse.json(
      { error: 'Enter a valid commission percent between 0 and 100' },
      { status: 400 },
    );
  }

  await prisma.$executeRaw`
    INSERT INTO system_settings (
      id,
      "approvalSmsNotificationsEnabled",
      "agentCommissionAmount",
      "agentCommissionPercent",
      "createdAt",
      "updatedAt"
    )
    VALUES ('global', true, 0, ${percent}, NOW(), NOW())
    ON CONFLICT (id) DO UPDATE SET
      "agentCommissionPercent" = ${percent},
      "updatedAt" = NOW()
  `;

  return NextResponse.json({ percent });
}
