import { UnsavedForm } from '@/components/shared/unsaved-changes';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { CatalogForm } from '@/components/catalog/catalog-form';
import { getCatalog } from '@/lib/actions/catalog';

export const dynamic = 'force-dynamic';

export default async function EditCatalogProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const product = (await getCatalog()).find(p => p.id === id);
  if (!product) notFound();
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-4">
        <Link href="/dashboard/catalog"><Button variant="outline" size="icon"><ArrowLeft className="h-4 w-4" /></Button></Link>
        <h1 className="text-2xl font-bold tracking-tight">Edit catalog product</h1>
      </div>
      <div className="max-w-2xl mx-auto w-full"><UnsavedForm><CatalogForm product={product} /></UnsavedForm></div>
    </div>
  );
}
