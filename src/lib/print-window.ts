import { getPrintSettings } from './actions/print-settings';
import { DEFAULT_PRINT_SETTINGS, withPrintDefaults, type PrintSettings } from './print-settings';

const LAST_USED = 'print-templates';

/** The saved templates, or the last ones used on this device when they can't be loaded. */
async function currentSettings(): Promise<PrintSettings> {
  try {
    const result = await getPrintSettings();
    if (result.success) {
      try {
        localStorage.setItem(LAST_USED, JSON.stringify(result.settings));
      } catch {
        // Storage full or turned off: only the fallback is lost
      }
      return result.settings;
    }
  } catch (error) {
    console.error('Error loading print templates:', error);
  }
  try {
    return withPrintDefaults(JSON.parse(localStorage.getItem(LAST_USED) || 'null'));
  } catch {
    return DEFAULT_PRINT_SETTINGS;
  }
}

type PrintOptions = {
  /** False only shows the paper. */
  print?: boolean;
  width?: number;
  /** Use these instead of the saved templates (test prints). */
  settings?: PrintSettings;
};

/**
 * Opens a paper in its own window and prints it. Returns false when the pop-up was blocked.
 * The window opens before the templates load, because browsers only allow it right after a click.
 */
export function openPrintWindow(build: (settings: PrintSettings) => string, { print = true, width = 400, settings }: PrintOptions = {}): boolean {
  const printWindow = window.open('', '_blank', `width=${width},height=600`);
  if (!printWindow) return false;
  printWindow.document.write('<p style="font-family:sans-serif;padding:16px">Preparing…</p>');
  printWindow.focus();

  void (async () => {
    const html = build(settings ?? (await currentSettings()));
    if (printWindow.closed) return;
    printWindow.document.open();
    printWindow.document.write(html);
    printWindow.document.close();
    // The logo has to be drawn before the print dialog takes its picture of the page
    await Promise.all(Array.from(printWindow.document.images, image => image.decode().catch(() => {})));
    if (print && !printWindow.closed) printWindow.print();
  })();
  return true;
}
