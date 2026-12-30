import { UnsavedForm } from '@/components/shared/unsaved-changes';
import { NewJobForm } from '@/components/repairs/new-job-form';
import { getCatalog } from '@/lib/actions/catalog';
import { getCustomers } from '@/lib/actions/customers';
import { getRepairJobs } from '@/lib/actions/repair-jobs';
import { priceHistory } from '@/lib/repair-pricing';

export const dynamic = 'force-dynamic';

export default async function NewJobPage({ searchParams }: { searchParams: Promise<{ customerId?: string }> }) {
  const [customers, catalog, jobs, { customerId }] = await Promise.all([getCustomers(), getCatalog(), getRepairJobs(), searchParams]);

  // Models to suggest while typing: phones the store sells and phones it has repaired
  const models = new Map<string, { make: string; model: string }>();
  [...catalog.map(c => ({ make: c.brand, model: c.model })), ...jobs.map(j => ({ make: j.deviceMake, model: j.deviceModel }))].forEach(m => {
    const key = (m.model || '').trim().toLowerCase();
    if (key && !models.has(key)) models.set(key, { make: (m.make || '').trim(), model: m.model.trim() });
  });

  return (
    <UnsavedForm>
      <NewJobForm
        customers={customers}
        models={[...models.values()].sort((a, b) => a.model.localeCompare(b.model))}
        prices={priceHistory(jobs)}
        initialCustomerId={customerId}
      />
    </UnsavedForm>
  );
}
