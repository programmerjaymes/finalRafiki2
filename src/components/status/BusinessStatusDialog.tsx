'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';

export type StatusItem = {
  id: string;
  imageUrl: string;
  images?: Array<{ id: string; imageUrl: string; sortOrder: number }>;
  price: number;
  currency: string;
  description: string;
  createdAt: string;
  business: {
    id: string;
    name: string;
    isVerified?: boolean;
    phone?: string | null;
    whatsapp?: string | null;
  };
};

type BusinessStatusDialogProps = {
  open: boolean;
  onClose: () => void;
  businessName: string;
  businessId: string;
  statuses: StatusItem[];
  sw?: boolean;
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

export default function BusinessStatusDialog({
  open,
  onClose,
  businessName,
  businessId,
  statuses,
  sw = false,
}: BusinessStatusDialogProps) {
  const slides = useMemo(() => {
    const out: Array<{
      key: string;
      imageUrl: string;
      price: number;
      currency: string;
      description: string;
      createdAt: string;
    }> = [];
    for (const status of statuses) {
      const photos =
        status.images?.length
          ? status.images
          : [{ id: status.id, imageUrl: status.imageUrl, sortOrder: 0 }];
      for (const photo of photos) {
        out.push({
          key: `${status.id}-${photo.id}`,
          imageUrl: photo.imageUrl,
          price: status.price,
          currency: status.currency,
          description: status.description,
          createdAt: status.createdAt,
        });
      }
    }
    return out;
  }, [statuses]);

  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (!open) return;
    setIndex(0);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
      if (event.key === 'ArrowRight') {
        setIndex((current) =>
          slides.length ? (current + 1) % slides.length : 0,
        );
      }
      if (event.key === 'ArrowLeft') {
        setIndex((current) =>
          slides.length
            ? (current - 1 + slides.length) % slides.length
            : 0,
        );
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose, slides.length]);

  if (!open || slides.length === 0) return null;

  const slide = slides[index];

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={sw ? 'Status za biashara' : 'Business statuses'}
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-lg overflow-hidden rounded-3xl bg-gray-950 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="relative aspect-[4/5] bg-gray-900">
          <img
            src={slide.imageUrl}
            alt={slide.description}
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/10 to-black/30" />

          <button
            type="button"
            onClick={onClose}
            className="absolute right-3 top-3 rounded-full bg-black/60 px-3 py-1.5 text-sm font-bold text-white"
          >
            ✕
          </button>

          {slides.length > 1 && (
            <>
              <button
                type="button"
                aria-label="Previous"
                onClick={() =>
                  setIndex(
                    (current) =>
                      (current - 1 + slides.length) % slides.length,
                  )
                }
                className="absolute left-3 top-1/2 -translate-y-1/2 rounded-full bg-black/55 px-3 py-2 text-white"
              >
                ‹
              </button>
              <button
                type="button"
                aria-label="Next"
                onClick={() =>
                  setIndex((current) => (current + 1) % slides.length)
                }
                className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-black/55 px-3 py-2 text-white"
              >
                ›
              </button>
              <span className="absolute right-3 top-14 rounded-full bg-black/60 px-2.5 py-1 text-xs font-bold text-white">
                {index + 1}/{slides.length}
              </span>
            </>
          )}

          <div className="absolute inset-x-0 bottom-0 p-5">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-white/70">
              Rafiki Status
            </p>
            <h3 className="mt-1 text-xl font-black text-white">
              {businessName}
            </h3>
            <span
              className="mt-3 inline-flex rounded-full border-2 border-white/80 px-3.5 py-1.5 text-sm font-black text-gray-950 shadow-lg"
              style={{
                background:
                  'linear-gradient(135deg, #FFE566 0%, #FDD00D 40%, #F59E0B 100%)',
                boxShadow:
                  '0 8px 20px -6px rgba(245, 158, 11, 0.65), 0 0 0 1px rgba(143, 14, 39, 0.12)',
              }}
            >
              {formatPrice(slide.price, slide.currency)}
            </span>
            <p className="mt-3 line-clamp-4 text-sm leading-6 text-white/90">
              {slide.description}
            </p>
            <p className="mt-2 text-xs font-semibold text-white/75">
              {(() => {
                if (!slide.createdAt) return sw ? 'Imewekwa leo' : 'Posted today';
                const date = new Date(slide.createdAt);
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
              })()}
            </p>
            <Link
              href={`/businesses/${businessId}`}
              className="mt-4 inline-flex rounded-full bg-white px-4 py-2 text-sm font-bold text-gray-950"
              onClick={onClose}
            >
              {sw ? 'Fungua biashara' : 'Open business'}
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
