import { UnsavedForm } from '@/components/shared/unsaved-changes';
import { AddGeneralItemForm } from '@/components/general-inventory/add-form';

export default function AddGeneralItemPage() {
  return (
    <div className="container mx-auto py-6">
      <UnsavedForm><AddGeneralItemForm /></UnsavedForm>
    </div>
  );
}