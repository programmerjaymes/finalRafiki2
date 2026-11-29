import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import bcrypt from 'bcryptjs';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { getMobileUser } from '@/lib/mobileAuth';

type ReferralRow = {
  id: string;
  name: string;
  createdAt: Date;
  isApproved: boolean;
  agentCommissionAmount: number | null;
  agentCommissionPaid: boolean;
  agentCommissionPaidAt: Date | null;
  bundleName: string | null;
  bundlePrice: number | null;
};

async function payload(agentId: string) {
  const [agent] = await prisma.$queryRaw<
    Array<{ id: string; name: string; referralCode: string }>
  >`
    SELECT id, name, "referralCode" FROM users u
    WHERE id = ${agentId}
      AND (role::text = 'AGENT' OR EXISTS (
        SELECT 1 FROM user_role_assignments r WHERE r."userId" = u.id AND r.role = 'AGENT'
      ))
    LIMIT 1
  `;
  if (!agent) return null;

  const businesses = await prisma.$queryRaw<ReferralRow[]>`
    SELECT
      b.id,
      b.name,
      b."createdAt",
      b."isApproved",
      b."agentCommissionAmount",
      b."agentCommissionPaid",
      b."agentCommissionPaidAt",
      bn.name AS "bundleName",
      bn.price AS "bundlePrice"
    FROM businesses b
    LEFT JOIN bundles bn ON bn.id = b."bundleId"
    WHERE b."referralAgentId" = ${agentId}
    ORDER BY b."createdAt" DESC
  `;

  const [settings] = await prisma.$queryRaw<
    Array<{ agentCommissionPercent: number | null }>
  >`SELECT "agentCommissionPercent" FROM system_settings WHERE id = 'global' LIMIT 1`;

  const totalEarned = businesses.reduce(
    (sum, b) => sum + (b.agentCommissionAmount || 0),
    0,
  );
  const totalPaid = businesses.reduce(
    (sum, b) => sum + (b.agentCommissionPaid ? b.agentCommissionAmount || 0 : 0),
    0,
  );

  return {
    agent,
    businesses,
    commissionPercent: settings?.agentCommissionPercent ?? 0,
    totals: {
      totalEarned,
      totalPaid,
      amountClaimable: totalEarned - totalPaid,
    },
  };
}

export async function GET(request: Request) {
  const session = await getServerSession(authOptions);
  const mobileUser = session?.user?.id ? null : await getMobileUser(request);
  const userId = session?.user?.id || mobileUser?.id;
  if (!userId) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const result = await payload(userId);
  if (!result) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  return NextResponse.json(result);
}

/** Mobile authentication until the app adopts cookie sessions. */
export async function POST(request: NextRequest) {
  const { email, phone, password } = await request.json();
  if ((!email && !phone) || !password) {
    return NextResponse.json({ error: 'Credentials are required' }, { status: 400 });
  }
  const [user] = email
    ? await prisma.$queryRaw<Array<{ id: string; hashedPassword: string | null }>>`
        SELECT id, "hashedPassword" FROM users u
        WHERE email = ${email}
          AND (role::text = 'AGENT' OR EXISTS (
            SELECT 1 FROM user_role_assignments r WHERE r."userId" = u.id AND r.role = 'AGENT'
          ))
        LIMIT 1
      `
    : await prisma.$queryRaw<Array<{ id: string; hashedPassword: string | null }>>`
        SELECT id, "hashedPassword" FROM users u
        WHERE phone = ${phone}
          AND (role::text = 'AGENT' OR EXISTS (
            SELECT 1 FROM user_role_assignments r WHERE r."userId" = u.id AND r.role = 'AGENT'
          ))
        LIMIT 1
      `;
  if (
    !user?.hashedPassword ||
    !(await bcrypt.compare(password, user.hashedPassword))
  ) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  return NextResponse.json(await payload(user.id));
}
