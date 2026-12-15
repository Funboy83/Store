import { redirect } from 'next/navigation';

// Phones are now added to stock on a purchase receipt (pick a catalog product, scan IMEIs).
export default function AddInventoryPage() {
  redirect('/dashboard/inventory/receive');
}
