import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions, getUserFromSession } from '@/lib/auth';
import { getMobileUser } from '@/lib/mobileAuth';
import { prisma } from '@/lib/prisma';
import { saveProductImages } from '@/lib/imageStorage';

export const dynamic = 'force-dynamic';
const DAY_MS = 24 * 60 * 60 * 1000;

async function currentUser(request: Request) {
  const mobile = await getMobileUser(request);
  if (mobile) return mobile;
  return getUserFromSession(await getServerSession(authOptions));
}

type StatusRow = { id:string; businessId:string; authorId:string; imageUrl:string; images:Array<{id:string;imageUrl:string;sortOrder:number}>|null; price:number; currency:string; description:string; createdAt:Date; expiresAt:Date; businessName:string; businessLogo:string|null; businessPhone:string|null; businessWhatsapp:string|null; businessVerified:boolean; authorName:string; authorImage:string|null };
function serialize(row:StatusRow) { const images=row.images?.length?row.images:[{id:`${row.id}-primary`,imageUrl:row.imageUrl,sortOrder:0}];return { id:row.id,businessId:row.businessId,authorId:row.authorId,imageUrl:images[0].imageUrl,images,price:row.price,currency:row.currency,description:row.description,createdAt:row.createdAt,expiresAt:row.expiresAt,business:{id:row.businessId,name:row.businessName,logo:row.businessLogo,phone:row.businessPhone,whatsapp:row.businessWhatsapp,isVerified:row.businessVerified},author:{id:row.authorId,name:row.authorName,image:row.authorImage} }; }

async function getStatuses(request: Request) {
  const url = new URL(request.url);
  const mine = url.searchParams.get('mine') === 'true';
  const search = (url.searchParams.get('search') || '').trim();
  const pattern = `%${search}%`;
  const limit = Math.min(Math.max(Number(url.searchParams.get('limit')) || 30, 1), 100);
  const user = mine ? await currentUser(request) : null;
  if (mine && !user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const rows = mine
    ? await prisma.$queryRaw<StatusRow[]>`SELECT s.*, COALESCE((SELECT json_agg(json_build_object('id',i.id,'imageUrl',i."imageUrl",'sortOrder',i."sortOrder") ORDER BY i."sortOrder") FROM rafiki_status_images i WHERE i."statusId"=s.id),'[]'::json) AS images, b.name AS "businessName", b.logo AS "businessLogo", b.phone AS "businessPhone", b.whatsapp AS "businessWhatsapp", b."isVerified" AS "businessVerified", u.name AS "authorName", u.image AS "authorImage" FROM rafiki_statuses s JOIN businesses b ON b.id=s."businessId" JOIN users u ON u.id=s."authorId" WHERE s."authorId"=${user!.id} AND (${search}='' OR b.name ILIKE ${pattern} OR s.description ILIKE ${pattern}) ORDER BY s."createdAt" DESC LIMIT ${limit}`
    : await prisma.$queryRaw<StatusRow[]>`SELECT s.*, COALESCE((SELECT json_agg(json_build_object('id',i.id,'imageUrl',i."imageUrl",'sortOrder',i."sortOrder") ORDER BY i."sortOrder") FROM rafiki_status_images i WHERE i."statusId"=s.id),'[]'::json) AS images, b.name AS "businessName", b.logo AS "businessLogo", b.phone AS "businessPhone", b.whatsapp AS "businessWhatsapp", b."isVerified" AS "businessVerified", u.name AS "authorName", u.image AS "authorImage" FROM rafiki_statuses s JOIN businesses b ON b.id=s."businessId" JOIN users u ON u.id=s."authorId" WHERE s."expiresAt">NOW() AND b."isApproved"=true AND (${search}='' OR b.name ILIKE ${pattern} OR s.description ILIKE ${pattern}) ORDER BY s."createdAt" DESC LIMIT ${limit}`;
  const statuses=rows.map(serialize);
  const businesses = mine ? await prisma.business.findMany({
    where: { ownerId: user!.id },
    select: { id: true, name: true, isApproved: true, bundle: { select: { maxImages: true } } },
    orderBy: { name: 'asc' },
  }) : undefined;
  return NextResponse.json({ statuses, businesses, serverTime: new Date().toISOString() }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function GET(request:Request){try{return await getStatuses(request)}catch(error){console.error('GET /api/rafiki-statuses:',error);return NextResponse.json({error:'Could not load Rafiki statuses.'},{status:500})}}

async function createStatus(request: Request) {
  const user = await currentUser(request);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await request.json().catch(() => null) as null | Record<string, unknown>;
  const businessId = typeof body?.businessId === 'string' ? body.businessId : '';
  const images = Array.isArray(body?.images) ? body.images.filter((item):item is string=>typeof item==='string'&&item.length>0) : typeof body?.image === 'string'&&body.image ? [body.image] : [];
  const description = typeof body?.description === 'string' ? body.description.trim() : '';
  const price = Number(body?.price);
  if (!businessId || !images.length || !description || !Number.isFinite(price) || price < 0) {
    return NextResponse.json({ error: 'Business, product photo, valid price, and description are required.' }, { status: 400 });
  }
  if (description.length > 1000) return NextResponse.json({ error: 'Description must not exceed 1,000 characters.' }, { status: 400 });

  const business = await prisma.business.findFirst({ where: { id: businessId, ownerId: user.id }, select: { id: true, isApproved: true, bundle: { select: { maxImages: true } } } });
  if (!business) return NextResponse.json({ error: 'You can only post for a business you own.' }, { status: 403 });
  if (!business.isApproved) return NextResponse.json({ error: 'The business must be approved before posting a status.' }, { status: 409 });
  const maxImages=Math.max(1,business.bundle.maxImages);
  if(images.length>maxImages)return NextResponse.json({error:`Your bundle allows up to ${maxImages} status photo${maxImages===1?'':'s'}.`,maxImages},{status:400});

  const imageUrls = await saveProductImages(images);
  const imageUrl=imageUrls[0];
  const id=crypto.randomUUID(); const expiresAt=new Date(Date.now()+DAY_MS);
  await prisma.$transaction(async tx=>{await tx.$executeRaw`INSERT INTO rafiki_statuses (id,"businessId","authorId","imageUrl",price,currency,description,"expiresAt") VALUES (${id},${businessId},${user.id},${imageUrl},${price},'TZS',${description},${expiresAt})`;for(let index=0;index<imageUrls.length;index+=1){await tx.$executeRaw`INSERT INTO rafiki_status_images (id,"statusId","imageUrl","sortOrder") VALUES (${crypto.randomUUID()},${id},${imageUrls[index]},${index})`;}});
  const [created]=await prisma.$queryRaw<StatusRow[]>`SELECT s.*, COALESCE((SELECT json_agg(json_build_object('id',i.id,'imageUrl',i."imageUrl",'sortOrder',i."sortOrder") ORDER BY i."sortOrder") FROM rafiki_status_images i WHERE i."statusId"=s.id),'[]'::json) AS images, b.name AS "businessName", b.logo AS "businessLogo", b.phone AS "businessPhone", b.whatsapp AS "businessWhatsapp", b."isVerified" AS "businessVerified", u.name AS "authorName", u.image AS "authorImage" FROM rafiki_statuses s JOIN businesses b ON b.id=s."businessId" JOIN users u ON u.id=s."authorId" WHERE s.id=${id}`;
  return NextResponse.json(serialize(created), { status: 201 });
}

export async function POST(request:Request){try{return await createStatus(request)}catch(error){console.error('POST /api/rafiki-statuses:',error);return NextResponse.json({error:'Could not publish the Rafiki status.'},{status:500})}}
