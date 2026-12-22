import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { sharedWorkspace } from '../../../lib/cloud-store';
import SharedWork from '../../../components/shared-work';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: '공유 작업 · 뜨개 작업실', robots: { index: false, follow: false } };

export default async function SharePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const value = await sharedWorkspace(token);
  if (!value) notFound();
  return <SharedWork {...value} />;
}
