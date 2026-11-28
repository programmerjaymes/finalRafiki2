import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions, getUserFromSession } from '@/lib/auth';
import { getMobileUser } from '@/lib/mobileAuth';
import { prisma } from '@/lib/prisma';
import { deleteStoredImage } from '@/lib/imageStorage';

export const dynamic = 'force-dynamic';

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const mobile = await getMobileUser(request);
  const user = mobile || await getUserFromSession(await getServerSession(authOptions));
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await params;
  const [status] = await prisma.$queryRaw<Array<{ authorId:string; imageUrl:string; images:string[] }>>`SELECT s."authorId",s."imageUrl",COALESCE(array_agg(i."imageUrl") FILTER (WHERE i.id IS NOT NULL),ARRAY[s."imageUrl"]) AS images FROM rafiki_statuses s LEFT JOIN rafiki_status_images i ON i."statusId"=s.id WHERE s.id=${id} GROUP BY s.id LIMIT 1`;
  if (!status) return NextResponse.json({ error: 'Status not found.' }, { status: 404 });
  if (status.authorId !== user.id && user.role !== 'ADMIN') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  await prisma.$executeRaw`DELETE FROM rafiki_statuses WHERE id=${id}`;
  await Promise.all([...new Set(status.images)].map(deleteStoredImage));
  return NextResponse.json({ ok: true });
}
