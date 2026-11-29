import { NextResponse } from 'next/server'
import { unstable_cache, revalidateTag } from 'next/cache'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { getMobileUser } from '@/lib/mobileAuth'
import { prisma } from '@/lib/prisma'

export const dynamic = 'force-dynamic'

export const revalidate = 3600

const getPaidBundles = unstable_cache(
  async () => {
    return prisma.bundle.findMany({
      where: { price: { gt: 0 } },
      orderBy: { price: 'asc' },
    })
  },
  ['bundles', 'paid', 'v1'],
  { revalidate, tags: ['bundles'] },
)

const getAllBundles = unstable_cache(
  async () => {
    return prisma.bundle.findMany({
      orderBy: { price: 'asc' },
    })
  },
  ['bundles', 'all', 'v1'],
  { revalidate, tags: ['bundles'] },
)

/** Public catalog hides free (price = 0) bundles. Admins can request all with ?all=1. */
export async function GET(request: Request) {
  try {
    const url = new URL(request.url)
    const wantAll = url.searchParams.get('all') === '1'
    let includeFree = false

    if (wantAll) {
      const session = await getServerSession(authOptions)
      const mobile = session?.user?.id ? null : await getMobileUser(request)
      if (session?.user?.role === 'ADMIN' || mobile?.role === 'ADMIN') {
        includeFree = true
      }
    }

    const bundles = includeFree ? await getAllBundles() : await getPaidBundles()
    return NextResponse.json(bundles, {
      headers: {
        'Cache-Control': includeFree
          ? 'private, no-store'
          : 'public, s-maxage=3600, stale-while-revalidate=86400',
      },
    })
  } catch (error) {
    console.error('Error fetching bundles:', error)
    return NextResponse.json(
      { error: 'Failed to fetch bundles' },
      { status: 500 },
    )
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json()

    const {
      name,
      price,
      duration,
      description,
      allowedFields,
      maxImages,
      allowsVideo,
      allowsAnalytics,
      advancedAnalytics,
      featured,
    } = body

    if (!name || price === undefined || price === null || !duration || !allowedFields) {
      return NextResponse.json(
        { error: 'Missing required fields' },
        { status: 400 },
      )
    }

    const parsedPrice = parseFloat(price)
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      return NextResponse.json(
        { error: 'Enter a valid non-negative price' },
        { status: 400 },
      )
    }

    const bundle = await prisma.bundle.create({
      data: {
        name,
        price: parsedPrice,
        duration: parseInt(duration),
        description,
        allowedFields,
        maxImages: maxImages ? parseInt(maxImages) : 1,
        allowsVideo: Boolean(allowsVideo),
        allowsAnalytics: Boolean(allowsAnalytics),
        advancedAnalytics: Boolean(advancedAnalytics),
        featured: Boolean(featured),
      },
    })

    revalidateTag('bundles')
    return NextResponse.json(bundle, { status: 201 })
  } catch (error) {
    console.error('Error creating bundle:', error)
    return NextResponse.json(
      { error: 'Failed to create bundle' },
      { status: 500 },
    )
  }
}
