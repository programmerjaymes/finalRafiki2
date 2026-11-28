'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { fileToBase64 } from '@/lib/fileToBase64';
import { useLocale } from '@/lib/useLocale';

type Business = { id: string; name: string; isApproved: boolean; bundle?: { maxImages: number } };
type Status = {
  id: string; imageUrl: string; images?: Array<{id:string;imageUrl:string;sortOrder:number}>; price: number; currency: string; description: string; createdAt: string; expiresAt: string;
  business: { id: string; name: string; logo?: string | null; phone?: string | null; whatsapp?: string | null; isVerified: boolean };
};

export default function RafikiStatusFeed({ ownerMode = false }: { ownerMode?: boolean }) {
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
  const [search,setSearch]=useState('');
  const [imageIndexes,setImageIndexes]=useState<Record<string,number>>({});

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const params=new URLSearchParams();if(ownerMode){params.set('mine','true');params.set('limit','100')}if(search.trim())params.set('search',search.trim());
      const response = await fetch(`/api/rafiki-statuses${params.size?`?${params}`:''}`, { cache: 'no-store' });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || 'Could not load statuses.');
      setStatuses(payload.statuses || []); setBusinesses(payload.businesses || []);
      if (payload.businesses?.length === 1) setBusinessId((current)=>current||payload.businesses[0].id);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not load statuses.'); }
    finally { setLoading(false); }
  }, [ownerMode,search]);

  useEffect(() => { const timer=window.setTimeout(()=>void load(),300);return()=>window.clearTimeout(timer); }, [load]);
  const approvedBusinesses = useMemo(() => businesses.filter((item) => item.isApproved), [businesses]);
  const selectedBusiness=businesses.find(item=>item.id===businessId);const maxImages=Math.max(1,selectedBusiness?.bundle?.maxImages||1);

  async function selectPhotos(files:FileList|null) {
    if (!files?.length) return;const chosen=Array.from(files);
    if(chosen.some(file=>!file.type.startsWith('image/'))){setError(sw?'Chagua mafaili ya picha pekee.':'Choose image files only.');return}
    if(chosen.some(file=>file.size>8*1024*1024)){setError(sw?'Kila picha isizidi MB 8.':'Each photo must not exceed 8 MB.');return}
    if(images.length+chosen.length>maxImages){setError(sw?`Kifurushi chako kinaruhusu picha ${maxImages} pekee.`:`Your bundle allows up to ${maxImages} photos.`);return}
    setImages(current=>[...current,...await Promise.all(chosen.map(fileToBase64))]);setImageNames(current=>[...current,...chosen.map(file=>file.name)]);setError('');
  }

  async function publish(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      const response = await fetch('/api/rafiki-statuses', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ businessId, price, description, images }) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || 'Could not publish status.');
      setStatuses((items) => [payload, ...items]); setPrice(''); setDescription(''); setImages([]); setImageNames([]);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not publish status.'); }
    finally { setBusy(false); }
  }

  async function remove(id: string) {
    if (!window.confirm(sw ? 'Ufuta status hii?' : 'Delete this status?')) return;
    const response = await fetch(`/api/rafiki-statuses/${id}`, { method: 'DELETE' });
    if (response.ok) setStatuses((items) => items.filter((item) => item.id !== id));
  }

  return <div className="mx-auto w-full max-w-7xl">
    {ownerMode && <section className="mb-8 overflow-hidden rounded-3xl border border-gray-200 bg-white shadow-sm dark:border-gray-800 dark:bg-gray-900">
      <div className="border-b border-gray-100 bg-gradient-to-r from-[#8f0e27] to-[#5f091a] px-6 py-7 text-white dark:border-gray-800 sm:px-8">
        <p className="mb-2 text-sm font-bold uppercase tracking-[0.18em] text-white/70">Rafiki Status</p>
        <h1 className="text-3xl font-black">{sw ? 'Weka bidhaa yako ya leo' : "Share today's product"}</h1>
        <p className="mt-2 max-w-2xl text-base text-white/80">{sw ? 'Ongeza picha, bei na maelezo. Status itaonekana kwa saa 24 kwenye tovuti na programu.' : 'Add a photo, price, and description. Your status will be visible for 24 hours on the website and app.'}</p>
      </div>
      <form onSubmit={publish} className="grid gap-5 p-6 sm:p-8 lg:grid-cols-2">
        <label className="block"><span className="mb-2 block text-sm font-bold text-gray-800 dark:text-gray-100">{sw ? 'Biashara' : 'Business'}</span><select required value={businessId} onChange={(e) => setBusinessId(e.target.value)} className="h-12 w-full rounded-xl border-gray-300 text-base dark:border-gray-700 dark:bg-gray-800"><option value="">{sw ? 'Chagua biashara' : 'Choose business'}</option>{approvedBusinesses.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</select>{businesses.length > 0 && approvedBusinesses.length === 0 && <small className="mt-2 block text-amber-700">{sw ? 'Biashara yako lazima iidhinishwe kwanza.' : 'Your business must be approved first.'}</small>}</label>
        <label className="block"><span className="mb-2 block text-sm font-bold text-gray-800 dark:text-gray-100">{sw ? 'Bei ya bidhaa (TZS)' : 'Product price (TZS)'}</span><input required min="0" step="1" inputMode="numeric" type="number" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="25,000" className="h-12 w-full rounded-xl border-gray-300 text-base dark:border-gray-700 dark:bg-gray-800" /></label>
        <label className="block lg:col-span-2"><span className="mb-2 block text-sm font-bold text-gray-800 dark:text-gray-100">{sw ? 'Picha ya bidhaa' : 'Product photo'}</span><span className="flex min-h-36 cursor-pointer items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed border-gray-300 bg-gray-50 text-center dark:border-gray-700 dark:bg-gray-800">{image ? <img src={image} alt="" className="h-52 w-full object-cover" /> : <span className="px-5 text-base text-gray-500">{sw ? 'Bonyeza kuchagua picha (hadi MB 8)' : 'Tap to choose a photo (up to 8 MB)'}</span>}<input required={!image} type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => void selectPhoto(e.target.files?.[0])} /></span>{imageName && <small className="mt-2 block text-gray-500">{imageName}</small>}</label>
        <label className="block lg:col-span-2"><span className="mb-2 block text-sm font-bold text-gray-800 dark:text-gray-100">{sw ? 'Maelezo ya bidhaa' : 'Product description'}</span><textarea required maxLength={1000} rows={4} value={description} onChange={(e) => setDescription(e.target.value)} placeholder={sw ? 'Eleza bidhaa, ukubwa, rangi au namna ya kuagiza…' : 'Describe the product, size, colour, or how to order…'} className="w-full rounded-xl border-gray-300 text-base dark:border-gray-700 dark:bg-gray-800" /><small className="float-right text-gray-500">{description.length}/1000</small></label>
        {error && <p className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-700 lg:col-span-2">{error}</p>}
        <button disabled={busy || approvedBusinesses.length === 0} className="min-h-12 rounded-xl bg-[#8f0e27] px-6 text-base font-bold text-white disabled:cursor-not-allowed disabled:opacity-50 lg:col-span-2">{busy ? (sw ? 'Inachapisha…' : 'Publishing…') : (sw ? 'Chapisha status' : 'Publish status')}</button>
      </form>
    </section>}

    <div className="mb-5 flex items-end justify-between gap-4"><div><p className="text-sm font-bold uppercase tracking-[0.16em] text-[#8f0e27]">Rafiki Status</p><h2 className="mt-1 text-2xl font-black text-gray-950 dark:text-white">{ownerMode ? (sw ? 'Status zako' : 'Your statuses') : (sw ? 'Bidhaa mpya leo' : 'Fresh products today')}</h2></div>{!ownerMode && <Link href="/business-status" className="rounded-xl bg-[#8f0e27] px-4 py-3 text-sm font-bold text-white">{sw ? 'Weka status' : 'Post a status'}</Link>}</div>
    {loading ? <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{[1,2,3].map((item) => <div key={item} className="h-96 animate-pulse rounded-3xl bg-gray-200 dark:bg-gray-800" />)}</div> : error && !ownerMode ? <p className="rounded-2xl bg-red-50 p-5 text-red-700">{error}</p> : statuses.length === 0 ? <div className="rounded-3xl border border-dashed border-gray-300 p-12 text-center text-base text-gray-500">{sw ? 'Hakuna status za bidhaa kwa sasa.' : 'There are no product statuses right now.'}</div> : <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{statuses.map((item) => <article key={item.id} className="overflow-hidden rounded-3xl border border-gray-200 bg-white shadow-sm transition hover:-translate-y-1 hover:shadow-xl dark:border-gray-800 dark:bg-gray-900"><div className="relative aspect-[4/3] bg-gray-100"><img src={item.imageUrl} alt={item.description} className="h-full w-full object-cover" /><span className="absolute bottom-3 left-3 rounded-full bg-black/75 px-3 py-1.5 text-sm font-bold text-white backdrop-blur">{new Intl.NumberFormat('en-TZ',{style:'currency',currency:item.currency,maximumFractionDigits:0}).format(item.price)}</span></div><div className="p-5"><div className="flex items-center justify-between gap-3"><Link href={`/businesses/${item.business.id}`} className="font-bold text-gray-950 hover:text-[#8f0e27] dark:text-white">{item.business.name}{item.business.isVerified && <span className="ml-1 text-blue-600">✓</span>}</Link><time className="text-xs text-gray-500">{new Intl.RelativeTimeFormat(sw?'sw':'en',{numeric:'auto'}).format(Math.max(-1,-Math.floor((Date.now()-new Date(item.createdAt).getTime())/3600000)),'hour')}</time></div><p className="mt-3 line-clamp-4 text-base leading-6 text-gray-600 dark:text-gray-300">{item.description}</p>{ownerMode && <button onClick={() => void remove(item.id)} className="mt-4 text-sm font-bold text-red-600">{sw ? 'Futa status' : 'Delete status'}</button>}</div></article>)}</div>}
  </div>;
}
