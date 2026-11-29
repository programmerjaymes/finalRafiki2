import { NextResponse, after } from 'next/server';
import { unstable_cache, revalidateTag } from 'next/cache';
import { getServerSession } from 'next-auth';
import { authOptions, getUserFromSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { Prisma } from '@prisma/client';
import bcrypt from 'bcryptjs';
import {
  getLocaleFromRequest,
  localizedCategoryFields,
  type AppLocale,
} from '@/lib/categoryLocale';
import { saveProductImages, saveLogoImage, saveProductImage } from '@/lib/imageStorage';
import { normalizeWhatsapp } from '@/lib/phoneNumber';
import { setBusinessWhatsapp } from '@/lib/businessWhatsapp';
import { businessTextSearchWhere } from '@/lib/businessSearch';
import { notifyApprovalAdministrator } from '@/lib/approvalSmsNotification';

export const dynamic = 'force-dynamic';

function toBigIntOrUndefined(value: unknown) {
  if (value === null || value === undefined || value === '') return undefined;
  if (typeof value === 'bigint') return value;
  if (typeof value === 'number') return BigInt(value);
  if (typeof value === 'string') return BigInt(value);
  return undefined;
}

function jsonSafe<T>(data: T): T {
  return JSON.parse(
    JSON.stringify(data, (_key, value) => (typeof value === 'bigint' ? value.toString() : value))
  );
}

const BUSINESSES_PUBLIC_LIST_REVALIDATE = 120;

const fetchPublicBusinessList = unstable_cache(
  async (page: number, limit: number, locale: AppLocale) => {
    const skip = (page - 1) * limit;
    const where: Prisma.BusinessWhereInput = {
      isApproved: true,
    };
    const businessListArgs = {
      skip,
      take: limit,
      where,
      orderBy: {
        createdAt: 'desc' as const,
      },
      include: {
        category: {
          select: {
            name: true,
            icon: true,
          },
        },
        owner: {
          select: {
            name: true,
            email: true,
            image: true,
          },
        },
        region: {
          select: {
            name: true,
          },
        },
        district: {
          select: {
            name: true,
          },
        },
        ward: {
          select: {
            name: true,
          },
        },
        bundle: {
          select: {
            name: true,
            price: true,
            duration: true,
          },
        },
      },
    };

    const [businesses, total] = await Promise.all([
      prisma.business.findMany(businessListArgs),
      prisma.business.count({ where }),
    ]);

    // Fetch images for all businesses
    const businessIds = businesses.map(b => b.id);
    let businessImages: Array<{ businessId: string; id: string; imageData: string; sortOrder: number }> = [];
    
    if (businessIds.length > 0) {
      const inClause = businessIds.map(id => `'${id}'`).join(',');
      businessImages = await prisma.$queryRawUnsafe(`
        SELECT DISTINCT ON ("businessId") "businessId", id, "imageData", "sortOrder" 
        FROM business_images 
        WHERE "businessId" IN (${inClause})
        ORDER BY "businessId", "sortOrder" ASC
      `);
    }

    const imagesByBusiness: Record<string, Array<{ id: string; imageData: string; sortOrder: number }>> = {};
    businessImages.forEach((img) => {
      if (!imagesByBusiness[img.businessId]) imagesByBusiness[img.businessId] = [];
      imagesByBusiness[img.businessId].push({ id: img.id, imageData: img.imageData, sortOrder: img.sortOrder });
    });

    const businessesWithImages = businesses.map((b) => ({
      ...b,
      images: imagesByBusiness[b.id] || [],
      category: {
        icon: b.category.icon,
        name: localizedCategoryFields(b.category, locale).name,
      },
    }));

    return jsonSafe({
      businesses: businessesWithImages,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit),
      },
    });
  },
  ['businesses-public-list', 'v2'],
  { revalidate: BUSINESSES_PUBLIC_LIST_REVALIDATE, tags: ['businesses'] },
);

// GET all businesses with pagination and search
export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const page = parseInt(url.searchParams.get('page') || '1');
    const limit = parseInt(url.searchParams.get('limit') || '10');
    const search = url.searchParams.get('search') || '';
    const categoryId = url.searchParams.get('category') || undefined;
    const regionId = url.searchParams.get('region') || undefined;
    const districtId = url.searchParams.get('district') || undefined;
    const wardId = url.searchParams.get('ward') || undefined;
    const isApproved = url.searchParams.get('isApproved');
    const isVerified = url.searchParams.get('isVerified');
    const ownerId = url.searchParams.get('ownerId') || undefined;
    const lean = url.searchParams.get('lean') === 'true';
    const approvalQueue = url.searchParams.get('approvalQueue');
    const expiryStatus = url.searchParams.get('expiryStatus');
    const adminView = url.searchParams.get('adminView') === 'true';
    const duplicateName = url.searchParams.get('duplicateName') === 'true';

    const skip = (page - 1) * limit;

    if (!search && !categoryId && !regionId && !districtId && !wardId && isApproved === null && isVerified === null && !url.searchParams.get('ownerId') && !expiryStatus && !adminView) {
      const locale = getLocaleFromRequest(request);
      const payload = await fetchPublicBusinessList(page, limit, locale);
      return NextResponse.json(payload, {
        headers: {
          Vary: 'Cookie',
          'Cache-Control': `public, s-maxage=${BUSINESSES_PUBLIC_LIST_REVALIDATE}, stale-while-revalidate=600`,
        },
      });
    }

    // Build the where condition
    const where: Prisma.BusinessWhereInput = {};
    
    // Handle isApproved and isVerified filters with OR logic
    if (isApproved === 'false' && isVerified === 'false') {
      where.OR = [
        { isApproved: false },
        { isVerified: false },
      ];
    } else if (isApproved === 'false') {
      where.isApproved = false;
    } else if (isVerified === 'false') {
      where.isVerified = false;
    }
    if (approvalQueue === 'pending') where.deactivationReason = null;

    // A bundle starts on the business registration date. bundleExpiresAt is
    // persisted at creation as createdAt + the selected bundle's duration.
    const now = new Date();
    const nearExpiryCutoff = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    if (expiryStatus === 'near') {
      where.bundleExpiresAt = { gte: now, lte: nearExpiryCutoff };
    } else if (expiryStatus === 'expired') {
      where.bundleExpiresAt = { lt: now };
    } else if (expiryStatus === 'active') {
      where.bundleExpiresAt = { gte: now };
    }
    
    if (search) {
      const textSearch = businessTextSearchWhere(search);
      if (textSearch) {
        if (where.OR) {
          where.AND = [{ OR: where.OR }, textSearch];
          delete where.OR;
        } else if (textSearch.OR) {
          where.OR = textSearch.OR;
        } else if (textSearch.AND) {
          where.AND = textSearch.AND;
        }
      }
    }
    
    if (categoryId) {
      where.categoryId = categoryId;
      
      // Track category search
      await trackCategorySearch(categoryId);
    }
    
    if (regionId) {
      where.regionId = toBigIntOrUndefined(regionId);

      // Track location search
      await trackLocationSearch(BigInt(regionId));
    }

    if (districtId) {
      where.districtId = toBigIntOrUndefined(districtId);
    }

    if (wardId) {
      where.wardId = toBigIntOrUndefined(wardId);
    }

    const session = await getServerSession(authOptions);
    const role = session?.user?.role;

    if (adminView && role !== 'ADMIN' && role !== 'BUSINESS_REGISTRAR') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    if (duplicateName && role !== 'ADMIN' && role !== 'BUSINESS_REGISTRAR') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    // Pending-approval lists are admin-only (used by notification bell)
    if (isApproved !== null || isVerified !== null) {
      if (role !== 'ADMIN') {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
    }

    // Security: Enforce business owners can only see their own businesses
    if (role === 'BUSINESS_OWNER') {
      // Force ownerId to be the current user's ID
      where.ownerId = session!.user!.id;
    } else if (role === 'AGENT') {
      (where as Prisma.BusinessWhereInput & { referralAgentId: string }).referralAgentId = session!.user!.id;
    } else if (ownerId) {
      // Admin/Registrar can filter by any ownerId
      where.ownerId = ownerId;
    } else if (
      role !== 'ADMIN' &&
      isApproved === null &&
      isVerified === null
    ) {
      // Public search: only approved listings (matches cached public list)
      where.isApproved = true;
    }

    if (duplicateName) {
      const repeatedBusinesses = await prisma.$queryRaw<Array<{ id: string }>>`
        SELECT business.id
        FROM businesses AS business
        INNER JOIN (
          SELECT LOWER(REGEXP_REPLACE(TRIM(name), '[[:space:]]+', ' ', 'g')) AS normalized_name
          FROM businesses
          WHERE TRIM(name) <> ''
          GROUP BY LOWER(REGEXP_REPLACE(TRIM(name), '[[:space:]]+', ' ', 'g'))
          HAVING COUNT(*) > 1
        ) AS repeated
          ON LOWER(REGEXP_REPLACE(TRIM(business.name), '[[:space:]]+', ' ', 'g')) = repeated.normalized_name
      `;
      where.id = { in: repeatedBusinesses.map((business) => business.id) };
    }

    const businessListArgs = {
      skip,
      take: limit,
      where,
      orderBy: {
        createdAt: 'desc' as const,
      },
      include: {
        category: {
          select: {
            name: true,
            icon: true,
          },
        },
        owner: {
          select: {
            name: true,
            email: true,
            image: true,
          },
        },
        region: {
          select: {
            name: true,
          },
        },
        district: {
          select: {
            name: true,
          },
        },
        ward: {
          select: {
            name: true,
          },
        },
        bundle: {
          select: {
            name: true,
            price: true,
            duration: true,
          },
        },
        renewalRequests: {
          where: { status: 'PENDING' as const },
          orderBy: { requestedAt: 'desc' as const },
          take: 1,
          select: {
            id: true,
            status: true,
            requestedAt: true,
            newBundle: { select: { id: true, name: true, price: true, duration: true } },
          },
        },
      },
    };

    const [businesses, total] = await Promise.all([
      prisma.business.findMany(businessListArgs),
      prisma.business.count({ where }),
    ]);

    // Fetch images for all businesses in a single query
    const businessIds = businesses.map(b => b.id);
    let businessImages: Array<{ businessId: string; id: string; imageData: string; sortOrder: number }> = [];
    
    if (businessIds.length > 0) {
      const inClause = businessIds.map(id => `'${id}'`).join(',');
      if (lean) {
        // Lean mode: only fetch the first image per business (much smaller payload)
        businessImages = await prisma.$queryRawUnsafe(`
          SELECT DISTINCT ON ("businessId") "businessId", id, "imageData", "sortOrder" 
          FROM business_images 
          WHERE "businessId" IN (${inClause})
          ORDER BY "businessId", "sortOrder" ASC
        `);
      } else {
        businessImages = await prisma.$queryRawUnsafe(`
          SELECT "businessId", id, "imageData", "sortOrder" 
          FROM business_images 
          WHERE "businessId" IN (${inClause})
          ORDER BY "sortOrder" ASC
        `);
      }
    }

    // Group images by business
    const imagesByBusiness: Record<string, Array<{ id: string; imageData: string; sortOrder: number }>> = {};
    businessImages.forEach((img) => {
      if (!imagesByBusiness[img.businessId]) {
        imagesByBusiness[img.businessId] = [];
      }
      imagesByBusiness[img.businessId].push({
        id: img.id,
        imageData: img.imageData,
        sortOrder: img.sortOrder,
      });
    });

    // Attach images to each business
    const businessesWithImages = businesses.map((b) => ({
      ...b,
      images: imagesByBusiness[b.id] || [],
    }));
    
    // Defer analytics so list results return immediately (admin search was blocking on N+1 inserts).
    if (search || categoryId || regionId || districtId || wardId) {
      const session = await getServerSession(authOptions);
      const userId = session?.user?.id ?? null;
      const businessRows = businesses.map((b) => ({ id: b.id }));
      const queryText = search || '';
      const catId = categoryId || null;
      const regId = regionId || null;
      const resultTotal = total;

      after(async () => {
        try {
          const uuid = crypto.randomUUID();
          await prisma.$executeRaw`
            INSERT INTO search_queries 
            ("id", "queryText", "userId", "categoryId", "regionId", "resultCount", "createdAt") 
            VALUES 
            (${uuid}, ${queryText}, ${userId}, ${catId}, ${regId}, ${resultTotal}, NOW())
          `;

          if (businessRows.length > 0) {
            await Promise.all(
              businessRows.map((business, i) => {
                const resultUuid = crypto.randomUUID();
                return prisma.$executeRaw`
                  INSERT INTO search_result_businesses 
                  ("id", "searchQueryId", "businessId", "position", "wasClicked", "createdAt") 
                  VALUES 
                  (${resultUuid}, ${uuid}, ${business.id}, ${i + 1}, FALSE, NOW())
                `;
              }),
            );
            await Promise.all(
              businessRows.map((b) =>
                prisma.business.update({
                  where: { id: b.id },
                  data: { viewCount: { increment: 1 } },
                }),
              ),
            );
          }
        } catch (error) {
          console.error('Error tracking search query:', error);
        }
      });
    }

    const locale = getLocaleFromRequest(request);
    const businessesOut = businessesWithImages.map((b) => ({
      ...b,
      category: {
        icon: b.category.icon,
        name: localizedCategoryFields(b.category, locale).name,
      },
    }));

    return NextResponse.json(
      jsonSafe({
        businesses: businessesOut,
        pagination: {
          page,
          limit,
          total,
          pages: Math.ceil(total / limit),
        },
      }),
      { headers: { Vary: 'Cookie' } }
    );
  } catch (err) {
    console.error('Error fetching businesses:', err);
    const errorMessage = err instanceof Error ? err.message : 'Failed to fetch businesses';
    return NextResponse.json(
      { error: errorMessage },
      { status: 500 }
    );
  }
}

// Helper function to track category searches
async function trackCategorySearch(categoryId: string) {
  try {
    // Check if record exists using raw SQL
    const existingRecords = await prisma.$queryRaw`
      SELECT id FROM category_searches WHERE "categoryId" = ${categoryId} LIMIT 1
    ` as Array<{ id: string }>;
    
    if (existingRecords.length > 0) {
      // Update existing record
      await prisma.$executeRaw`
        UPDATE category_searches 
        SET "searchCount" = "searchCount" + 1, "lastSearched" = NOW() 
        WHERE id = ${existingRecords[0].id}
      `;
    } else {
      // Create new record
      const uuid = crypto.randomUUID();
      await prisma.$executeRaw`
        INSERT INTO category_searches (id, "categoryId", "searchCount", "lastSearched") 
        VALUES (${uuid}, ${categoryId}, 1, NOW())
      `;
    }
  } catch (error) {
    console.error('Error tracking category search:', error);
    // Don't throw error to prevent blocking the main API functionality
  }
}

// Helper function to track location searches
async function trackLocationSearch(regionId: bigint) {
  try {
    // Check if record exists using raw SQL
    const existingRecords = await prisma.$queryRaw`
      SELECT id FROM location_searches WHERE "regionId" = ${regionId} LIMIT 1
    ` as Array<{ id: string }>;
    
    if (existingRecords.length > 0) {
      // Update existing record
      await prisma.$executeRaw`
        UPDATE location_searches 
        SET "searchCount" = "searchCount" + 1, "lastSearched" = NOW() 
        WHERE id = ${existingRecords[0].id}
      `;
    } else {
      // Create new record
      const uuid = crypto.randomUUID();
      await prisma.$executeRaw`
        INSERT INTO location_searches (id, "regionId", "searchCount", "lastSearched") 
        VALUES (${uuid}, ${regionId}, 1, NOW())
      `;
    }
  } catch (error) {
    console.error('Error tracking location search:', error);
    // Don't throw error to prevent blocking the main API functionality
  }
}

// POST - Create a new business
export async function POST(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    const body = (await request.json()) as Record<string, unknown>;

    const ownerAuthEmail = body.ownerAuthEmail as string | undefined;
    const ownerAuthPassword = body.ownerAuthPassword as string | undefined;
    const ownerAuthPhone = body.ownerAuthPhone as string | undefined;
    delete body.ownerAuthEmail;
    delete body.ownerAuthPassword;
    delete body.ownerAuthPhone;

    let currentUser: Awaited<ReturnType<typeof prisma.user.findUnique>> | null = null;

    if (session) {
      currentUser = await getUserFromSession(session);
    }

    if (!currentUser && ownerAuthEmail && ownerAuthPassword) {
      const u = await prisma.user.findUnique({
        where: { email: ownerAuthEmail },
        select: { id: true, name: true, email: true, phone: true, role: true, image: true, createdAt: true, hashedPassword: true },
      });
      if (u?.hashedPassword && (await bcrypt.compare(ownerAuthPassword, u.hashedPassword))) {
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const { hashedPassword: _hp, ...safe } = u;
        currentUser = safe as Awaited<ReturnType<typeof prisma.user.findUnique>>;
      }
    }

    if (!currentUser && ownerAuthPhone && ownerAuthPassword) {
      const u = await prisma.user.findUnique({
        where: { phone: ownerAuthPhone },
        select: { id: true, name: true, email: true, phone: true, role: true, image: true, createdAt: true, hashedPassword: true },
      });
      if (u?.hashedPassword && (await bcrypt.compare(ownerAuthPassword, u.hashedPassword))) {
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const { hashedPassword: _hp, ...safe } = u;
        currentUser = safe as Awaited<ReturnType<typeof prisma.user.findUnique>>;
      }
    }

    if (!currentUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const isAdmin = currentUser.role === 'ADMIN';

    const {
      name,
      description,
      email,
      phone,
      street,
      regionId,
      districtId,
      wardId,
      bundleId,
      categoryId,
      categoryId2,
      transactionId,
      ownerId,
      logo,
      coverImage,
      website,
      facebook,
      instagram,
      twitter,
      whatsapp,
      allowsOnlineBooking,
      allowsDelivery,
      latitude,
      longitude,
      images,
      referralAgentId,
      referralCode,
      requestLocale,
    } = body as {
      name?: string;
      description?: string;
      email?: string;
      phone?: string;
      street?: string;
      regionId?: string;
      districtId?: string;
      wardId?: string;
      bundleId?: string;
      categoryId?: string;
      categoryId2?: string;
      transactionId?: string;
      ownerId?: string;
      logo?: string;
      coverImage?: string;
      website?: string;
      facebook?: string;
      instagram?: string;
      twitter?: string;
      whatsapp?: string;
      allowsOnlineBooking?: boolean;
      allowsDelivery?: boolean;
      latitude?: string;
      longitude?: string;
      images?: string[];
      referralAgentId?: string;
      referralCode?: string;
      requestLocale?: 'en' | 'sw';
    };
    const localized = (english: string, swahili: string) => requestLocale === 'sw' ? swahili : english;

    // Admin creation: ownerId required, transactionId optional
    if (isAdmin) {
      if (!name || !bundleId || !categoryId || !ownerId) {
        return NextResponse.json(
          { error: 'Missing required fields (name, bundleId, categoryId, ownerId)' },
          { status: 400 },
        );
      }
    } else {
      if (!name || !description || !email || !phone || !street || !regionId || !districtId || !wardId || !bundleId || !categoryId) {
        return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
      }
    }

    // Get the bundle to verify it exists and get its duration
    const bundle = await prisma.bundle.findUnique({
      where: { id: bundleId! },
    });

    if (!bundle) {
      return NextResponse.json({ error: 'Invalid bundle selected' }, { status: 400 });
    }

    if (!isAdmin && bundle.price > 0 && !transactionId) {
      return NextResponse.json(
        { error: 'Payment transaction reference is required for this bundle' },
        { status: 400 },
      );
    }

    // Calculate bundle expiry date
    const bundleExpiresAt = new Date();
    bundleExpiresAt.setDate(bundleExpiresAt.getDate() + bundle.duration);

    // Determine the owner
    const finalOwnerId = isAdmin && ownerId ? ownerId : currentUser.id;

    let referral: { id: string } | null = null;
    let commissionAmount: number | null = null;
    if (referralAgentId || referralCode) {
      if (!referralAgentId || !referralCode) {
        return NextResponse.json({ error: localized('Select an agent and enter their referral code', 'Chagua wakala na uandike msimbo wake wa rufaa') }, { status: 400 });
      }
      [referral] = await prisma.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM users u WHERE id = ${referralAgentId} AND (role::text = 'AGENT' OR EXISTS (SELECT 1 FROM user_role_assignments r WHERE r."userId" = u.id AND r.role = 'AGENT')) AND "referralCode" = ${referralCode.trim().toUpperCase()} LIMIT 1
      `;
      if (!referral) return NextResponse.json({ error: localized('The selected agent and referral code do not match', 'Wakala aliyechaguliwa na msimbo wa rufaa havilingani') }, { status: 400 });
      // Agents earn an admin-set % of the customer's paid bundle price (0 for free bundles).
      const [settings] = await prisma.$queryRaw<Array<{ agentCommissionPercent: number | null }>>`
        SELECT "agentCommissionPercent" FROM system_settings WHERE id = 'global' LIMIT 1
      `;
      const percent = Math.min(100, Math.max(0, settings?.agentCommissionPercent ?? 0));
      const paidBundlePrice = Math.max(0, Number(bundle.price) || 0);
      commissionAmount = Math.round(((paidBundlePrice * percent) / 100) * 100) / 100;
    }

    // Build business data
    const savedLogo = logo ? await saveLogoImage(logo) : null;
    const savedCover = coverImage ? await saveProductImage(coverImage) : null;
    const normalizedWhatsapp = normalizeWhatsapp(whatsapp as string | undefined);

    const businessData: Prisma.BusinessUncheckedCreateInput = {
      name: name!,
      description: description || null,
      email: email || null,
      phone: phone || null,
      street: street || null,
      website: website || null,
      facebook: facebook || null,
      instagram: instagram || null,
      twitter: twitter || null,
      allowsOnlineBooking: Boolean(allowsOnlineBooking),
      allowsDelivery: Boolean(allowsDelivery),
      regionId: toBigIntOrUndefined(regionId) ?? null,
      districtId: toBigIntOrUndefined(districtId) ?? null,
      wardId: toBigIntOrUndefined(wardId) ?? null,
      bundleId: bundleId!,
      categoryId: categoryId!,
      categoryId2: categoryId2 || null,
      bundleExpiresAt,
      ownerId: finalOwnerId,
      logo: savedLogo,
      coverImage: savedCover,
      latitude: latitude ? parseFloat(latitude) : null,
      longitude: longitude ? parseFloat(longitude) : null,
      isVerified: isAdmin,
      isApproved: isAdmin,
    };

    // Only include regionId/districtId/wardId if they are provided
    if (!regionId || !districtId || !wardId) {
      // For admin, these are optional - use raw SQL to allow NULL foreign keys
      const id = crypto.randomUUID().replace(/-/g, '').substring(0, 25);
      await prisma.$executeRaw`
        INSERT INTO businesses (id, name, description, phone, email, street, logo, 
          regionId, districtId, wardId, bundleId, categoryId, categoryId2, 
          bundleExpiresAt, ownerId, latitude, longitude, isVerified, isApproved, createdAt, updatedAt)
        VALUES (${id}, ${name}, ${description || null}, ${phone || null}, ${email || null}, ${street || null}, ${logo || null},
          ${regionId || null}, ${districtId || null}, ${wardId || null}, ${bundleId}, ${categoryId}, ${categoryId2 || null},
          ${bundleExpiresAt}, ${finalOwnerId}, ${latitude ? parseFloat(latitude) : null}, ${longitude ? parseFloat(longitude) : null}, 
          ${isAdmin}, ${isAdmin}, NOW(), NOW())
      `;
      if (referral) {
        await prisma.$executeRaw`UPDATE businesses SET "referralAgentId" = ${referral.id}, "agentCommissionAmount" = ${commissionAmount} WHERE id = ${id}`;
      }

      if (isAdmin) {
        await prisma.businessApprovalLog.create({
          data: { businessId: id, approvedById: currentUser.id },
        });
      }

      // Save product images as files and store paths
      if (images && Array.isArray(images) && images.length > 0) {
        const imagePaths = await saveProductImages(images);
        for (let i = 0; i < imagePaths.length; i++) {
          const imgId = crypto.randomUUID().replace(/-/g, '').substring(0, 25);
          await prisma.$executeRaw`
            INSERT INTO business_images (id, "businessId", "imageData", "sortOrder", "createdAt")
            VALUES (${imgId}, ${id}, ${imagePaths[i]}, ${i}, NOW())
          `;
        }
      }

      const createdBiz = await prisma.business.findUnique({
        where: { id },
        include: {
          category: {
            select: { name: true, icon: true },
          },
          owner: { select: { name: true, email: true } },
          bundle: true,
        },
      });

      if (createdBiz) {
        await prisma.businessBundleHistory.create({
          data: {
            businessId: createdBiz.id,
            bundleId: bundle.id,
            bundleName: bundle.name,
            bundlePrice: bundle.price,
            bundleDuration: bundle.duration,
            startedAt: createdBiz.createdAt,
            expiresAt: createdBiz.bundleExpiresAt,
            source: 'INITIAL',
          },
        });
      }

      if (normalizedWhatsapp) {
        await setBusinessWhatsapp(id, normalizedWhatsapp);
      }

      const loc = getLocaleFromRequest(request);
      const bizOut =
        createdBiz && createdBiz.category
          ? {
              ...createdBiz,
              category: {
                icon: createdBiz.category.icon,
                name: localizedCategoryFields(createdBiz.category, loc).name,
              },
            }
          : createdBiz;

      if (!isAdmin && createdBiz) after(() => notifyApprovalAdministrator(createdBiz));
      revalidateTag('businesses');
      return NextResponse.json(jsonSafe(bizOut), {
        status: 201,
        headers: { Vary: 'Cookie' },
      });
    }

    // Standard creation with all foreign keys present
    const business = await prisma.business.create({
      data: businessData,
      include: {
        bundle: true,
        owner: {
          select: {
            name: true,
            email: true
          }
        }
      }
    });
    if (referral) {
      await prisma.$executeRaw`UPDATE businesses SET "referralAgentId" = ${referral.id}, "agentCommissionAmount" = ${commissionAmount} WHERE id = ${business.id}`;
    }

    await prisma.businessBundleHistory.create({
      data: {
        businessId: business.id,
        bundleId: bundle.id,
        bundleName: bundle.name,
        bundlePrice: bundle.price,
        bundleDuration: bundle.duration,
        startedAt: business.createdAt,
        expiresAt: business.bundleExpiresAt,
        source: 'INITIAL',
      },
    });

    if (isAdmin) {
      await prisma.businessApprovalLog.create({
        data: { businessId: business.id, approvedById: currentUser.id },
      });
    }

    if (normalizedWhatsapp) {
      await setBusinessWhatsapp(business.id, normalizedWhatsapp);
    }

    // Save product images as files and store paths
    if (images && Array.isArray(images) && images.length > 0) {
      const imagePaths = await saveProductImages(images);
      for (let i = 0; i < imagePaths.length; i++) {
        const imgId = crypto.randomUUID().replace(/-/g, '').substring(0, 25);
        await prisma.$executeRaw`
          INSERT INTO business_images (id, "businessId", "imageData", "sortOrder", "createdAt")
          VALUES (${imgId}, ${business.id}, ${imagePaths[i]}, ${i}, NOW())
        `;
      }
    }

    // Create payment record only for non-admin paid bundles
    if (!isAdmin && transactionId && bundle.price > 0) {
      const isManualPending = transactionId.startsWith('MANUAL-PENDING');
      await prisma.payment.create({
        data: {
          amount: bundle.price,
          paymentReference: transactionId,
          paymentStatus: isManualPending ? 'PENDING' : 'COMPLETED',
          paymentMethod: isManualPending ? 'BANK_TRANSFER' : 'MOBILE_MONEY',
          businessId: business.id,
          userId: currentUser.id,
          bundleId: bundle.id
        }
      });
    }

    if (!isAdmin) after(() => notifyApprovalAdministrator(business));
    revalidateTag('businesses');
    return NextResponse.json(jsonSafe(business), { status: 201 });
  } catch (err) {
    console.error('Error creating business:', err);
    const errorMessage = err instanceof Error ? err.message : 'Failed to create business';
    return NextResponse.json(
      { error: errorMessage },
      { status: 500 }
    );
  }
}
