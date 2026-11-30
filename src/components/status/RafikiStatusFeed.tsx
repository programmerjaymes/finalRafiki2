'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { fileToBase64 } from '@/lib/fileToBase64';
import { useLocale } from '@/lib/useLocale';
import BusinessStatusDialog, {
  type StatusItem,
} from '@/components/status/BusinessStatusDialog';
import { brandColors } from '@/lib/brandColors';

type Business = {
  id: string;
  name: string;
  isApproved: boolean;
  bundle?: { maxImages: number };
};

type Status = StatusItem & {
  expiresAt?: string;
  business: StatusItem['business'] & {
    logo?: string | null;
  };
};

const MAX_DESCRIPTION_WORDS = 20;
const MAX_DESCRIPTION_CHARS = 120;

type StatusSlide = {
  key: string;
  imageUrl: string;
  price: number;
  currency: string;
  description: string;
  createdAt?: string;
};

function wordCount(text: string) {
  return text
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
}

function formatPostedAt(iso: string | undefined, sw: boolean) {
  if (!iso) return sw ? 'Imewekwa leo' : 'Posted today';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return sw ? 'Imewekwa leo' : 'Posted today';
  }
  const formatted = new Intl.DateTimeFormat(sw ? 'sw-TZ' : 'en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
  return sw ? `Imewekwa ${formatted}` : `Posted ${formatted}`;
}

type BusinessGroup = {
  business: Status['business'];
  statuses: Status[];
  slides: StatusSlide[];
};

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

function BusinessStatusCarousel({
  slides,
  alt,
  businessName,
  verified,
  showBusinessMeta = false,
  sw = false,
}: {
  slides: StatusSlide[];
  alt: string;
  businessName?: string;
  verified?: boolean;
  showBusinessMeta?: boolean;
  sw?: boolean;
}) {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (slides.length <= 1) return;
    const timer = window.setInterval(() => {
      setIndex((current) => (current + 1) % slides.length);
    }, 3200);
    return () => window.clearInterval(timer);
  }, [slides.length]);

  if (!slides.length) {
    return (
      <div className="flex h-full items-center justify-center bg-gray-100 text-sm text-gray-500 dark:bg-gray-800">
        No image
      </div>
    );
  }

  const slide = slides[index] || slides[0];

  return (
    <div className="relative h-full overflow-hidden bg-gray-100 dark:bg-gray-800">
      {slides.map((item, i) => (
        <img
          key={item.key}
          src={item.imageUrl}
          alt={alt}
          className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-500 ${
            i === index ? 'opacity-100' : 'opacity-0'
          }`}
        />
      ))}
      {slides.length > 1 && (
        <span className="absolute right-3 top-3 z-10 rounded-full bg-black/65 px-2.5 py-1 text-xs font-bold text-white">
          {index + 1}/{slides.length}
        </span>
      )}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-transparent" />
      <div className="absolute inset-x-0 bottom-0 z-10 p-4">
        <span
          className="inline-flex rounded-full border-2 border-white/80 px-3.5 py-1.5 text-sm font-black text-gray-950 shadow-lg"
          style={{
            background:
              'linear-gradient(135deg, #FFE566 0%, #FDD00D 40%, #F59E0B 100%)',
            boxShadow:
              '0 8px 20px -6px rgba(245, 158, 11, 0.65), 0 0 0 1px rgba(143, 14, 39, 0.12)',
          }}
        >
          {formatPrice(slide.price, slide.currency)}
        </span>
        {showBusinessMeta && (
          <>
            <span className="ml-2 inline-flex rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wide text-gray-900">
              {slides.length} {sw ? 'picha' : slides.length === 1 ? 'photo' : 'photos'}
            </span>
            {businessName ? (
              <h3 className="mt-2 text-lg font-black text-white drop-shadow">
                {businessName}
                {verified ? <span className="ml-1 text-[#7dd3fc]">✓</span> : null}
              </h3>
            ) : null}
            <p className="mt-1 line-clamp-2 text-sm text-white/90">
              {slide.description}
            </p>
            <p className="mt-1.5 text-[11px] font-semibold text-white/80">
              {formatPostedAt(slide.createdAt, sw)}
            </p>
          </>
        )}
        {!showBusinessMeta && (
          <p className="mt-2 text-[11px] font-semibold text-white/80">
            {formatPostedAt(slide.createdAt, sw)}
          </p>
        )}
      </div>
    </div>
  );
}

export default function RafikiStatusFeed({
  ownerMode = false,
}: {
  ownerMode?: boolean;
}) {
  const sw = useLocale() === 'sw';
  const [statuses, setStatuses] = useState<Status[]>([]);
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [businessId, setBusinessId] = useState('');
  const [price, setPrice] = useState('');
  const [description, setDescription] = useState('');
  const [images, setImages] = useState<string[]>([]);
  const [imageNames, setImageNames] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [photosRemainingToday, setPhotosRemainingToday] = useState(5);
  const [dialogBusinessId, setDialogBusinessId] = useState<string | null>(null);

  const load = useCallback(async (query: string) => {
    setLoading(true);
    setError('');
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 15000);
    try {
      const params = new URLSearchParams();
      if (ownerMode) {
        params.set('mine', 'true');
        params.set('limit', '100');
      } else {
        params.set('limit', '60');
      }
      if (query.trim()) params.set('search', query.trim());

      const response = await fetch(`/api/rafiki-statuses?${params.toString()}`, {
        cache: 'no-store',
        signal: controller.signal,
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload.error || 'Could not load statuses.');
      }

      setStatuses(Array.isArray(payload.statuses) ? payload.statuses : []);
      setBusinesses(Array.isArray(payload.businesses) ? payload.businesses : []);
      setPhotosRemainingToday(
        typeof payload.photosRemainingToday === 'number'
          ? payload.photosRemainingToday
          : 5,
      );
      if (payload.businesses?.length === 1) {
        setBusinessId((current) => current || payload.businesses[0].id);
      }
    } catch (reason) {
      if (reason instanceof DOMException && reason.name === 'AbortError') {
        setError(sw ? 'Imechelewa kupakia. Jaribu tena.' : 'Loading timed out. Try again.');
      } else {
        setError(
          reason instanceof Error ? reason.message : 'Could not load statuses.',
        );
      }
      setStatuses([]);
    } finally {
      window.clearTimeout(timeout);
      setLoading(false);
    }
  }, [ownerMode, sw]);

  useEffect(() => {
    const timer = window.setTimeout(() => setSearchQuery(search.trim()), 350);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    void load(searchQuery);
  }, [load, searchQuery]);

  const approvedBusinesses = useMemo(
    () => businesses.filter((item) => item.isApproved),
    [businesses],
  );
  const selectedBusiness = businesses.find((item) => item.id === businessId);
  const bundleMax = Math.max(1, selectedBusiness?.bundle?.maxImages || 1);
  const maxImages = Math.min(bundleMax, photosRemainingToday, 5);

  const businessGroups = useMemo(() => {
    const map = new Map<string, BusinessGroup>();
    for (const status of statuses) {
      const photos =
        status.images?.length
          ? status.images
          : [{ id: `${status.id}-primary`, imageUrl: status.imageUrl, sortOrder: 0 }];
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

  async function selectPhotos(files: FileList | null) {
    if (!files?.length) return;
    const chosen = Array.from(files);
    if (chosen.some((file) => !file.type.startsWith('image/'))) {
      setError(sw ? 'Chagua mafaili ya picha pekee.' : 'Choose image files only.');
      return;
    }
    if (chosen.some((file) => file.size > 8 * 1024 * 1024)) {
      setError(sw ? 'Kila picha isizidi MB 8.' : 'Each photo must not exceed 8 MB.');
      return;
    }
    if (images.length + chosen.length > maxImages) {
      setError(
        sw
          ? `Unaweza kupakia picha ${maxImages} pekee sasa (kiwango cha siku: 5).`
          : `You can upload up to ${maxImages} photos now (daily limit: 5).`,
      );
      return;
    }
    const encoded = await Promise.all(chosen.map(fileToBase64));
    setImages((current) => [...current, ...encoded]);
    setImageNames((current) => [...current, ...chosen.map((file) => file.name)]);
    setError('');
  }

  async function publish(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/rafiki-statuses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ businessId, price, description, images }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload.error || 'Could not publish status.');
      }
      setStatuses((items) => [payload, ...items]);
      setPrice('');
      setDescription('');
      setImages([]);
      setImageNames([]);
      setPhotosRemainingToday((current) =>
        Math.max(0, current - images.length),
      );
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : 'Could not publish status.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    if (!window.confirm(sw ? 'Ufuta status hii?' : 'Delete this status?')) return;
    const response = await fetch(`/api/rafiki-statuses/${id}`, {
      method: 'DELETE',
    });
    if (response.ok) {
      setStatuses((items) => items.filter((item) => item.id !== id));
    }
  }

  return (
    <div className="mx-auto w-full max-w-7xl">
      {ownerMode && (
        <section className="mb-8 overflow-hidden rounded-3xl border border-gray-200 bg-white shadow-sm dark:border-gray-800 dark:bg-gray-900">
          <div className="border-b border-gray-100 bg-gradient-to-r from-[#8f0e27] to-[#5f091a] px-6 py-7 text-white dark:border-gray-800 sm:px-8">
            <p className="mb-2 text-sm font-bold uppercase tracking-[0.18em] text-white/70">
              Rafiki Status
            </p>
            <h1 className="text-3xl font-black">
              {sw ? 'Weka bidhaa yako ya leo' : "Share today's product"}
            </h1>
            <p className="mt-2 max-w-2xl text-base text-white/80">
              {sw
                ? 'Ongeza picha, bei na maelezo. Status itaonekana kwa saa 24. Unaweza kupakia picha 5 kwa siku.'
                : 'Add a photo, price, and description. Your status stays live for 24 hours. You can post up to 5 photos per day.'}
            </p>
            <p className="mt-3 inline-flex rounded-full bg-white/15 px-3 py-1 text-sm font-semibold">
              {sw
                ? `Picha zilizobaki leo: ${photosRemainingToday}/5`
                : `Photos left today: ${photosRemainingToday}/5`}
            </p>
          </div>
          <form
            onSubmit={publish}
            className="grid gap-5 p-6 sm:p-8 lg:grid-cols-2"
          >
            <label className="block">
              <span className="mb-2 block text-sm font-bold text-gray-800 dark:text-gray-100">
                {sw ? 'Biashara' : 'Business'}
              </span>
              <select
                required
                value={businessId}
                onChange={(e) => {
                  setBusinessId(e.target.value);
                  setImages([]);
                  setImageNames([]);
                }}
                className="h-12 w-full rounded-xl border-gray-300 text-base dark:border-gray-700 dark:bg-gray-800"
              >
                <option value="">
                  {sw ? 'Chagua biashara' : 'Choose business'}
                </option>
                {approvedBusinesses.map((item) => (
                  <option value={item.id} key={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-2 block text-sm font-bold text-gray-800 dark:text-gray-100">
                {sw ? 'Bei ya bidhaa (TZS)' : 'Product price (TZS)'}
              </span>
              <input
                required
                min="0"
                step="1"
                inputMode="numeric"
                type="number"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="25,000"
                className="h-12 w-full rounded-xl border-gray-300 text-base dark:border-gray-700 dark:bg-gray-800"
              />
            </label>
            <label className="block lg:col-span-2">
              <span className="mb-2 block text-sm font-bold text-gray-800 dark:text-gray-100">
                {sw
                  ? `Picha za bidhaa (${images.length}/${maxImages})`
                  : `Product photos (${images.length}/${maxImages})`}
              </span>
              <span className="flex min-h-36 cursor-pointer items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed border-gray-300 bg-gray-50 text-center dark:border-gray-700 dark:bg-gray-800">
                <span className="px-5 text-base text-gray-500">
                  {sw
                    ? `Bonyeza kuchagua hadi picha ${maxImages}`
                    : `Tap to choose up to ${maxImages} photos`}
                </span>
                <input
                  required={!images.length}
                  multiple
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={(e) => void selectPhotos(e.target.files)}
                />
              </span>
              {images.length > 0 && (
                <span className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {images.map((image, index) => (
                    <span
                      className="relative overflow-hidden rounded-xl"
                      key={`${imageNames[index]}-${index}`}
                    >
                      <img
                        src={image}
                        alt=""
                        className="h-28 w-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={(event) => {
                          event.preventDefault();
                          setImages((items) =>
                            items.filter((_, i) => i !== index),
                          );
                          setImageNames((items) =>
                            items.filter((_, i) => i !== index),
                          );
                        }}
                        className="absolute right-1 top-1 rounded-full bg-black/75 px-2 py-1 text-white"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </span>
              )}
            </label>
            <label className="block lg:col-span-2">
              <span className="mb-2 block text-sm font-bold text-gray-800 dark:text-gray-100">
                {sw ? 'Maelezo mafupi' : 'Short description'}
              </span>
              <textarea
                required
                maxLength={MAX_DESCRIPTION_CHARS}
                rows={3}
                value={description}
                onChange={(e) => {
                  const next = e.target.value;
                  if (wordCount(next) > MAX_DESCRIPTION_WORDS) return;
                  setDescription(next);
                }}
                placeholder={
                  sw
                    ? 'Andika maelezo mafupi (maneno 20)…'
                    : 'Write a short description (20 words)…'
                }
                className="w-full rounded-xl border-gray-300 text-base dark:border-gray-700 dark:bg-gray-800"
              />
              <small className="float-right text-gray-500">
                {wordCount(description)}/{MAX_DESCRIPTION_WORDS}{' '}
                {sw ? 'maneno' : 'words'} · {description.length}/
                {MAX_DESCRIPTION_CHARS}
              </small>
            </label>
            {error && (
              <p className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-700 lg:col-span-2">
                {error}
              </p>
            )}
            <button
              disabled={
                busy ||
                approvedBusinesses.length === 0 ||
                photosRemainingToday <= 0
              }
              className="min-h-12 rounded-xl bg-[#8f0e27] px-6 text-base font-bold text-white disabled:cursor-not-allowed disabled:opacity-50 lg:col-span-2"
            >
              {busy
                ? sw
                  ? 'Inachapisha…'
                  : 'Publishing…'
                : sw
                  ? 'Chapisha status'
                  : 'Publish status'}
            </button>
          </form>
        </section>
      )}

      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-bold uppercase tracking-[0.16em] text-[#8f0e27]">
            Rafiki Status
          </p>
          <h2 className="mt-1 text-2xl font-black text-gray-950 dark:text-white">
            {ownerMode
              ? sw
                ? 'Status zako'
                : 'Your statuses'
              : sw
                ? 'Biashara zenye ofa leo'
                : 'Businesses with offers today'}
          </h2>
        </div>
        {!ownerMode && (
          <Link
            href="/business-status"
            className="rounded-xl bg-[#8f0e27] px-4 py-3 text-sm font-bold text-white"
          >
            {sw ? 'Weka status' : 'Post a status'}
          </Link>
        )}
        <label className="w-full">
          <span className="sr-only">
            {sw ? 'Tafuta status' : 'Search statuses'}
          </span>
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={
              sw
                ? 'Tafuta biashara au bidhaa…'
                : 'Search businesses or products…'
            }
            className="h-12 w-full rounded-xl border-gray-300 bg-white px-4 text-base dark:border-gray-700 dark:bg-gray-900"
          />
        </label>
      </div>

      {loading ? (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((item) => (
            <div
              key={item}
              className="h-80 animate-pulse rounded-3xl bg-gray-200 dark:bg-gray-800"
            />
          ))}
        </div>
      ) : error && !ownerMode ? (
        <div className="rounded-2xl bg-red-50 p-5 text-red-700">
          <p className="font-semibold">{error}</p>
          <button
            type="button"
            onClick={() => void load(searchQuery)}
            className="mt-3 rounded-xl bg-[#8f0e27] px-4 py-2 text-sm font-bold text-white"
          >
            {sw ? 'Jaribu tena' : 'Try again'}
          </button>
        </div>
      ) : ownerMode ? (
        statuses.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-gray-300 p-12 text-center text-base text-gray-500">
            {sw
              ? 'Hakuna status zinazolingana na utafutaji.'
              : 'No statuses match your search.'}
          </div>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {statuses.map((item) => {
              const photos =
                item.images?.length
                  ? item.images.map((image) => image.imageUrl)
                  : [item.imageUrl];
              return (
                <article
                  key={item.id}
                  className="overflow-hidden rounded-3xl border border-gray-200 bg-white shadow-sm dark:border-gray-800 dark:bg-gray-900"
                >
                  <div className="relative aspect-[4/3]">
                    <BusinessStatusCarousel
                      slides={photos.map((photo, index) => ({
                        key: `${item.id}-${index}`,
                        imageUrl: photo,
                        price: item.price,
                        currency: item.currency,
                        description: item.description,
                        createdAt: item.createdAt,
                      }))}
                      alt={item.description}
                      sw={sw}
                    />
                  </div>
                  <div className="p-5">
                    <p className="font-bold text-gray-950 dark:text-white">
                      {item.business.name}
                    </p>
                    <p className="mt-3 line-clamp-4 text-base leading-6 text-gray-600 dark:text-gray-300">
                      {item.description}
                    </p>
                    <button
                      type="button"
                      onClick={() => void remove(item.id)}
                      className="mt-4 text-sm font-bold text-red-600"
                    >
                      {sw ? 'Futa status' : 'Delete status'}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )
      ) : businessGroups.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-gray-300 p-12 text-center text-base text-gray-500">
          {sw
            ? 'Hakuna biashara zenye status hai kwa sasa.'
            : 'No businesses have live statuses right now.'}
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {businessGroups.map((group) => (
            <button
              type="button"
              key={group.business.id}
              onClick={() => setDialogBusinessId(group.business.id)}
              className="overflow-hidden rounded-3xl border border-gray-200 bg-white text-left shadow-sm transition hover:-translate-y-1 hover:shadow-xl dark:border-gray-800 dark:bg-gray-900"
            >
              <div className="relative aspect-[4/5]">
                <BusinessStatusCarousel
                  slides={group.slides}
                  alt={group.business.name}
                  businessName={group.business.name}
                  verified={group.business.isVerified}
                  showBusinessMeta
                  sw={sw}
                />
              </div>
            </button>
          ))}
        </div>
      )}

      <BusinessStatusDialog
        open={Boolean(dialogGroup)}
        onClose={() => setDialogBusinessId(null)}
        businessId={dialogGroup?.business.id || ''}
        businessName={dialogGroup?.business.name || ''}
        statuses={dialogGroup?.statuses || []}
        sw={sw}
      />
    </div>
  );
}
