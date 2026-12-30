'use server';

import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db, isConfigured } from '@/lib/firebase';
import { printSettingsSchema, withPrintDefaults, type PrintSettings } from '@/lib/print-settings';

const settingsRef = () => doc(db, 'app-data/cellsmart-data/settings/print_templates');

/** Fails instead of falling back to the defaults, so a bad connection can't look like "nothing saved". */
export async function getPrintSettings(): Promise<{ success: true; settings: PrintSettings } | { success: false; error: string }> {
  if (!isConfigured) return { success: false, error: 'The database is not connected.' };
  try {
    const snap = await getDoc(settingsRef());
    return { success: true, settings: withPrintDefaults(snap.data()) };
  } catch (error) {
    console.error('Error loading print templates:', error);
    return { success: false, error: 'Could not load the print templates.' };
  }
}

export async function savePrintSettings(settings: PrintSettings): Promise<{ success: boolean; error?: string }> {
  if (!isConfigured) return { success: false, error: 'The database is not connected.' };
  const parsed = printSettingsSchema.safeParse(settings);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };
  try {
    await setDoc(settingsRef(), { ...parsed.data, updatedAt: serverTimestamp() });
    return { success: true };
  } catch (error) {
    console.error('Error saving print templates:', error);
    return { success: false, error: 'Could not save the print templates. Please try again.' };
  }
}
