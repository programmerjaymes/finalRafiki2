'use client';

import Navbar from '@/components/landing/Navbar';
import Footer from '@/components/landing/Footer';
import RafikiStatusFeed from '@/components/status/RafikiStatusFeed';

export default function RafikiStatusPage() {
  return <div className="min-h-screen bg-gray-50 dark:bg-gray-950"><Navbar /><main className="rafiki-nav-offset px-4 py-8 sm:px-6 lg:px-8"><RafikiStatusFeed /></main><Footer /></div>;
}
