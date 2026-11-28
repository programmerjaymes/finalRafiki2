'use client';

import PageBreadcrumb from '@/components/PageBreadcrumb';
import RafikiStatusFeed from '@/components/status/RafikiStatusFeed';
import { useLocale } from '@/lib/useLocale';

export default function BusinessStatusPage() {
  const sw = useLocale() === 'sw';
  return <div><PageBreadcrumb items={[{ label: sw ? 'Dashibodi' : 'Dashboard', path: '/business-dashboard' }, { label: 'Rafiki Status' }]} className="mb-5" /><RafikiStatusFeed ownerMode /></div>;
}
