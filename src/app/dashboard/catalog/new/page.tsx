import { UnsavedForm } from '@/components/shared/unsaved-changes';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { CatalogForm } from '@/components/catalog/catalog-form';

export default async function NewCatalogProductPage({ searchParams }: { searchParams: Promise<{ upc?: string }> }) {
  const { upc } = await searchParams;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-4">
        <Link href="/dashboard/catalog"><Button variant="outline" size="icon"><ArrowLeft className="h-4 w-4" /></Button></Link>
        <h1 className="text-2xl font-bold tracking-tight">Add catalog product</h1>
      </div>
      <div className="max-w-2xl mx-auto w-full"><UnsavedForm><CatalogForm initialUpc={upc} /></UnsavedForm></div>
    </div>
  );
}
