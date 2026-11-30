'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { useLocale } from '@/lib/useLocale';
import { brandColors } from '@/lib/brandColors';
import BusinessStatusDialog, {
  type StatusItem,
} from '@/components/status/BusinessStatusDialog';

type StatusImage = { id?: string; imageUrl: string; sortOrder?: number };

type LandingStatus = StatusItem & {
  images?: StatusImage[];
  business: StatusItem['business'] & {
    logo?: string | null;
    isVerified: boolean;
  };
};

type BusinessGroup = {
  business: LandingStatus['business'];
  statuses: LandingStatus[];
  slides: Array<{
    key: string;
    imageUrl: string;
    price: number;
    currency: string;
    description: string;
    createdAt?: string;
  }>;
};

function formatPostedAt(iso: string | undefined, sw: boolean) {
  if (!iso) return sw ? 'Imewekwa leo' : 'Posted today';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return sw ? 'Imewekwa leo' : 'Posted today';
  const formatted = new Intl.DateTimeFormat(sw ? 'sw-TZ' : 'en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
  return sw ? `Imewekwa ${formatted}` : `Posted ${formatted}`;
}

function formatPrice(price: number, currency: string) {
  try {
    return new Intl.NumberFormat('en-TZ', {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).format(price);
  } catch {
    return `${currency} ${Math.round(price).toLocaleString()}`;
  }
}

function timeAgo(iso: string | undefined, sw: boolean) {
  if (!iso) return sw ? 'Leo' : 'Today';
  const ms = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(ms / 60000);
  if (mins < 1) return sw ? 'Sasa hivi' : 'Just now';
  if (mins < 60) return sw ? `Dakika ${mins}` : `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return sw ? `Saa ${hours}` : `${hours}h ago`;
  return sw ? 'Leo' : 'Today';
}

function logoSrc(logo: string | null | undefined) {
  if (!logo) return null;
  if (logo.startsWith('data:') || logo.startsWith('/') || logo.startsWith('http')) {
    return logo;
  }
  return `data:image/jpeg;base64,${logo}`;
}

function BusinessCardCarousel({
  group,
  sw,
  onOpen,
}: {
  group: BusinessGroup;
  sw: boolean;
  onOpen: () => void;
}) {
  const [index, setIndex] = useState(0);
  const slides = group.slides;

  useEffect(() => {
    if (slides.length <= 1) return;
    const timer = window.setInterval(() => {
      setIndex((current) => (current + 1) % slides.length);
    }, 3200);
    return () => window.clearInterval(timer);
  }, [slides.length]);

  const slide = slides[index] || slides[0];
  if (!slide) return null;

  return (
    <button
      type="button"
      onClick={onOpen}
      className="w-[72vw] max-w-[250px] shrink-0 snap-start overflow-hidden rounded-2xl border border-white/80 bg-white/90 text-left shadow-[0_12px_30px_-18px_rgba(15,23,42,0.45)] backdrop-blur transition hover:-translate-y-1 hover:shadow-[0_22px_40px_-20px_rgba(143,14,39,0.45)] dark:border-white/10 dark:bg-gray-900/90 sm:w-[230px]"
    >
      <div className="relative aspect-[4/5] overflow-hidden bg-gray-100 dark:bg-gray-800">
        {slides.map((item, i) => (
          <img
            key={item.key}
            src={item.imageUrl}
            alt={item.description}
            className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-500 ${
              i === index ? 'opacity-100' : 'opacity-0'
            }`}
          />
        ))}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-black/10 to-transparent" />

        <span className="absolute right-2.5 top-2.5 rounded-full bg-black/60 px-2 py-1 text-[10px] font-bold text-white backdrop-blur-sm">
          {slides.length} {sw ? 'picha' : slides.length === 1 ? 'photo' : 'photos'}
        </span>

        <span className="absolute left-2.5 top-2.5 rounded-full bg-white/90 px-2 py-1 text-[10px] font-bold text-gray-800 shadow-sm backdrop-blur-sm dark:bg-black/55 dark:text-white">
          {timeAgo(slide.createdAt, sw)}
        </span>

        <div className="absolute inset-x-0 bottom-0 p-3.5">
          <strong
            className="inline-flex rounded-full border-2 border-white/80 px-3.5 py-1.5 text-sm font-black text-gray-950 shadow-lg"
            style={{
              background:
                'linear-gradient(135deg, #FFE566 0%, #FDD00D 40%, #F59E0B 100%)',
              boxShadow:
                '0 8px 20px -6px rgba(245, 158, 11, 0.65), 0 0 0 1px rgba(143, 14, 39, 0.12)',
            }}
          >
            {formatPrice(slide.price, slide.currency)}
          </strong>
          <h3 className="mt-2 truncate text-[15px] font-extrabold text-white">
            {group.business.name}
            {group.business.isVerified && (
              <span className="ml-1 inline-flex align-middle text-[#7dd3fc]" aria-label="Verified">
                ✓
              </span>
            )}
          </h3>
          <p className="mt-0.5 line-clamp-2 text-xs leading-4 text-white/85">
            {slide.description}
          </p>
          <p className="mt-1.5 text-[11px] font-semibold text-white/80">
            {formatPostedAt(slide.createdAt, sw)}
          </p>
        </div>
      </div>
    </button>
  );
}

export default function LandingRafikiStatuses() {
  const locale = useLocale();
  const sw = locale === 'sw';
  const [statuses, setStatuses] = useState<LandingStatus[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogBusinessId, setDialogBusinessId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/rafiki-statuses?limit=60', { cache: 'no-store' })
      .then(async (response) => {
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.error || 'Unable to load statuses');
        if (active) {
          setStatuses(Array.isArray(payload.statuses) ? payload.statuses : []);
        }
      })
      .catch(() => {
        if (active) setStatuses([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const businessGroups = useMemo(() => {
    const map = new Map<string, BusinessGroup>();
    for (const status of statuses) {
      const photos =
        status.images?.length
          ? status.images
          : [{ id: `${status.id}-primary`, imageUrl: status.imageUrl }];
      const slides = photos
        .filter((photo) => Boolean(photo.imageUrl))
        .map((photo, index) => ({
          key: `${status.id}-${photo.id || index}`,
          imageUrl: photo.imageUrl,
          price: status.price,
          currency: status.currency,
          description: status.description,
          createdAt: status.createdAt,
        }));

      const existing = map.get(status.business.id);
      if (existing) {
        existing.statuses.push(status);
        existing.slides.push(...slides);
      } else {
        map.set(status.business.id, {
          business: status.business,
          statuses: [status],
          slides: [...slides],
        });
      }
    }
    return Array.from(map.values());
  }, [statuses]);

  const dialogGroup = businessGroups.find(
    (group) => group.business.id === dialogBusinessId,
  );

  const copy = {
    eyebrow: 'Rafiki Status',
    title: sw ? 'Bidhaa mpya leo' : 'Fresh products today',
    subtitle: sw
      ? 'Tazama ofa, bei na picha kutoka biashara za karibu — huisha baada ya saa 24.'
      : 'See offers, prices, and photos from local businesses — each post lasts 24 hours.',
    viewAll: sw ? 'Ona zote' : 'View all',
    live: sw ? 'Hai' : 'Live',
    emptyTitle: sw ? 'Bado hakuna status leo' : 'No statuses yet today',
    emptyDesc: sw
      ? 'Biashara zinapochapisha ofa mpya, zitaonekana hapa.'
      : 'When businesses post new offers, they will show up here.',
    explore: sw ? 'Fungua Rafiki Status' : 'Open Rafiki Status',
  };

  return (
    <section className="mb-7 md:mb-9" aria-label={copy.eyebrow}>
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.2 }}
        transition={{ duration: 0.45, ease: 'easeOut' }}
        className="relative overflow-hidden rounded-[1.75rem] border border-[#8f0e27]/12 bg-gradient-to-br from-[#fff8f6] via-white to-[#fff1e8] shadow-[0_18px_50px_-28px_rgba(143,14,39,0.45)] dark:border-[#fdd00d]/15 dark:from-[#1a0c10] dark:via-gray-950 dark:to-[#12090c]"
      >
        <div
          className="pointer-events-none absolute inset-0 opacity-40 dark:opacity-25"
          aria-hidden
          style={{
            backgroundImage: `
              radial-gradient(ellipse 55% 45% at 0% 0%, rgba(143,14,39,0.14), transparent 60%),
              radial-gradient(ellipse 40% 35% at 100% 10%, rgba(253,208,13,0.18), transparent 55%),
              ${brandColors.promoGridPattern}
            `,
          }}
        />

        <div className="relative p-4 sm:p-5 md:p-6">
          <div className="mb-4 flex flex-col gap-3 sm:mb-5 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-[0.16em] text-white shadow-sm"
                  style={{ backgroundColor: brandColors.accent }}
                >
                  <span className="relative flex h-1.5 w-1.5">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#fdd00d] opacity-75" />
                    <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-[#fdd00d]" />
                  </span>
                  {copy.live}
                </span>
                <p
                  className="text-[10px] font-bold uppercase tracking-[0.18em] sm:text-xs"
                  style={{ color: brandColors.accent }}
                >
                  {copy.eyebrow}
                </p>
              </div>
              <h2 className="mt-2 text-xl font-black tracking-tight text-gray-950 dark:text-white sm:text-2xl">
                {copy.title}
              </h2>
              <p className="mt-1 max-w-xl text-sm leading-relaxed text-gray-600 dark:text-gray-400">
                {copy.subtitle}
              </p>
            </div>

            <Link
              href="/rafiki-status"
              className="inline-flex shrink-0 items-center gap-2 self-start rounded-full px-4 py-2.5 text-sm font-bold text-white shadow-md transition hover:opacity-90 hover:shadow-lg sm:self-auto"
              style={{ backgroundColor: brandColors.accent }}
            >
              {copy.viewAll}
              <svg className="h-4 w-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden>
                <path
                  fillRule="evenodd"
                  d="M7.21 14.77a.75.75 0 01.02-1.06L11.168 10 7.23 6.29a.75.75 0 111.04-1.08l4.5 4.25a.75.75 0 010 1.08l-4.5 4.25a.75.75 0 01-1.06-.02z"
                  clipRule="evenodd"
                />
              </svg>
            </Link>
          </div>

          {loading ? (
            <div className="space-y-4">
              <div className="flex gap-3 overflow-hidden">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="flex w-16 shrink-0 flex-col items-center gap-2">
                    <div className="h-14 w-14 animate-pulse rounded-full bg-gray-200 dark:bg-gray-800" />
                    <div className="h-2.5 w-12 animate-pulse rounded bg-gray-200 dark:bg-gray-800" />
                  </div>
                ))}
              </div>
              <div className="flex gap-3 overflow-hidden">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div
                    key={i}
                    className="h-64 w-[70vw] max-w-[240px] shrink-0 animate-pulse rounded-2xl bg-gray-200/80 dark:bg-gray-800"
                  />
                ))}
              </div>
            </div>
          ) : businessGroups.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#8f0e27]/25 bg-white/60 px-6 py-10 text-center dark:border-[#fdd00d]/25 dark:bg-white/5">
              <div
                className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl text-white shadow-lg"
                style={{
                  background: `linear-gradient(145deg, ${brandColors.accent}, ${brandColors.burgundyDarker})`,
                }}
              >
                <svg className="h-7 w-7" viewBox="0 0 24 24" fill="none" aria-hidden>
                  <path
                    d="M4 7.5A2.5 2.5 0 016.5 5h11A2.5 2.5 0 0120 7.5v9a2.5 2.5 0 01-2.5 2.5h-11A2.5 2.5 0 014 16.5v-9z"
                    stroke="currentColor"
                    strokeWidth="1.6"
                  />
                  <path
                    d="M8 14l2.2-2.2a1 1 0 011.4 0L14 14l1.2-1.2a1 1 0 011.4 0L18 14"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <circle cx="9" cy="9" r="1.2" fill="currentColor" />
                </svg>
              </div>
              <h3 className="text-base font-bold text-gray-900 dark:text-white">{copy.emptyTitle}</h3>
              <p className="mt-1 max-w-sm text-sm text-gray-500 dark:text-gray-400">{copy.emptyDesc}</p>
              <Link
                href="/rafiki-status"
                className="mt-5 inline-flex rounded-full px-5 py-2.5 text-sm font-bold text-white shadow-md transition hover:opacity-90"
                style={{ backgroundColor: brandColors.accent }}
              >
                {copy.explore}
              </Link>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex snap-x gap-3 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {businessGroups.map((group, index) => {
                  const logo = logoSrc(group.business.logo);
                  return (
                    <motion.div
                      key={group.business.id}
                      initial={{ opacity: 0, scale: 0.9 }}
                      whileInView={{ opacity: 1, scale: 1 }}
                      viewport={{ once: true }}
                      transition={{ delay: index * 0.04, duration: 0.3 }}
                    >
                      <button
                        type="button"
                        onClick={() => setDialogBusinessId(group.business.id)}
                        className="group flex w-[4.5rem] shrink-0 snap-start flex-col items-center gap-1.5"
                      >
                        <span
                          className="rounded-full p-[2.5px] shadow-sm transition group-hover:scale-105"
                          style={{
                            background:
                              'conic-gradient(from 210deg, #8f0e27, #fdd00d, #c9a227, #8f0e27)',
                          }}
                        >
                          <span className="flex h-14 w-14 items-center justify-center overflow-hidden rounded-full bg-white ring-2 ring-white dark:bg-gray-900 dark:ring-gray-950">
                            {logo ? (
                              <img
                                src={logo}
                                alt=""
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <span
                                className="flex h-full w-full items-center justify-center text-lg font-black text-white"
                                style={{ backgroundColor: brandColors.accent }}
                              >
                                {group.business.name.charAt(0).toUpperCase()}
                              </span>
                            )}
                          </span>
                        </span>
                        <span className="w-full truncate text-center text-[11px] font-semibold text-gray-700 dark:text-gray-300">
                          {group.business.name}
                        </span>
                      </button>
                    </motion.div>
                  );
                })}
              </div>

              <div className="flex snap-x gap-3 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:gap-4">
                {businessGroups.map((group, index) => (
                  <motion.div
                    key={group.business.id}
                    initial={{ opacity: 0, y: 12 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true }}
                    transition={{ delay: Math.min(index * 0.05, 0.25), duration: 0.35 }}
                  >
                    <BusinessCardCarousel
                      group={group}
                      sw={sw}
                      onOpen={() => setDialogBusinessId(group.business.id)}
                    />
                  </motion.div>
                ))}
              </div>
            </div>
          )}
        </div>
      </motion.div>

      <BusinessStatusDialog
        open={Boolean(dialogGroup)}
        onClose={() => setDialogBusinessId(null)}
        businessId={dialogGroup?.business.id || ''}
        businessName={dialogGroup?.business.name || ''}
        statuses={dialogGroup?.statuses || []}
        sw={sw}
      />
    </section>
  );
}
