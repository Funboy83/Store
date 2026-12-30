import { z } from 'zod';

// What the store can change about its printed papers (Admin Panel > Print Templates).
// The layouts themselves are in print-templates.ts.

const line = z.string().max(120, 'Keep this under 120 characters');
const text = z.string().max(1500, 'Keep this under 1,500 characters');
const textSize = z.enum(['small', 'normal', 'large']);
const paperWidth = z.enum(['58', '80']);

export const LABEL_SIZES = {
  '2.25x1.25': { width: 2.25, height: 1.25, scale: 1, name: '2.25 × 1.25 inch' },
  '2x1': { width: 2, height: 1, scale: 0.85, name: '2 × 1 inch' },
  '3x2': { width: 3, height: 2, scale: 1.4, name: '3 × 2 inch' },
  '4x2': { width: 4, height: 2, scale: 1.55, name: '4 × 2 inch' },
} as const;

export type LabelSize = keyof typeof LABEL_SIZES;

export const printSettingsSchema = z.object({
  shop: z.object({
    name: line.trim().min(1, 'Enter the shop name'),
    tagline: line,
    address: z.string().max(300, 'Keep this under 300 characters'),
    phone: line,
    email: line,
    website: line,
    // Kept inside the settings record, so it is resized before upload
    logo: z.string().max(700_000, 'This logo is too large').regex(/^(data:image\/png;base64,[A-Za-z0-9+/=]+)?$/, 'Use a picture file for the logo'),
  }),
  invoice: z.object({
    title: line,
    color: z.string().regex(/^#[0-9a-f]{6}$/i, 'Pick a color'),
    textSize,
    showSummaryBox: z.boolean(),
    showInvoiceId: z.boolean(),
    showPayments: z.boolean(),
    showPrintDate: z.boolean(),
    totalLabel: line,
    paidLabel: line,
    balanceLabel: line,
    note: text,
    footer: text,
  }),
  receipt: z.object({
    title: line,
    paper: paperWidth,
    textSize,
    showProblem: z.boolean(),
    showParts: z.boolean(),
    warranty: text,
    footer: text,
  }),
  slip: z.object({
    title: line,
    paper: paperWidth,
    textSize,
    showShopInfo: z.boolean(),
    showImei: z.boolean(),
    showCondition: z.boolean(),
    showPrice: z.boolean(),
    footer: text,
  }),
  label: z.object({
    size: z.enum(Object.keys(LABEL_SIZES) as [LabelSize, ...LabelSize[]]),
    showShopName: z.boolean(),
    showDate: z.boolean(),
    showPhone: z.boolean(),
    showProblem: z.boolean(),
  }),
});

export type PrintSettings = z.infer<typeof printSettingsSchema>;
export type PrintSection = keyof PrintSettings;

export const DEFAULT_PRINT_SETTINGS: PrintSettings = {
  shop: { name: 'CellSmart', tagline: 'Phone Repair & Sales', address: '', phone: '', email: '', website: '', logo: '' },
  invoice: {
    title: 'INVOICE',
    color: '#2563eb',
    textSize: 'normal',
    showSummaryBox: true,
    showInvoiceId: true,
    showPayments: true,
    showPrintDate: true,
    totalLabel: 'TOTAL INVOICE',
    paidLabel: 'PAID',
    balanceLabel: 'BALANCE DUE',
    note: '',
    footer: 'Thank you for choosing {shop}!',
  },
  receipt: {
    title: 'REPAIR INVOICE',
    paper: '58',
    textSize: 'normal',
    showProblem: true,
    showParts: true,
    warranty: 'WARRANTY:\nParts: 90 Days | Labor: 30 Days',
    footer: 'Thank you for choosing {shop}!\nPlease keep this receipt',
  },
  slip: {
    title: '{shop} Repair',
    paper: '80',
    textSize: 'normal',
    showShopInfo: true,
    showImei: true,
    showCondition: true,
    showPrice: true,
    footer: 'Please bring this slip when you pick up.',
  },
  label: { size: '2.25x1.25', showShopName: false, showDate: true, showPhone: true, showProblem: true },
};

/** Saved settings on top of the defaults, so settings added later still have a value. */
export function withPrintDefaults(saved: unknown): PrintSettings {
  const source = (saved ?? {}) as Record<string, unknown>;
  const read = <K extends PrintSection>(key: K): PrintSettings[K] => {
    const parsed = printSettingsSchema.shape[key].safeParse({ ...DEFAULT_PRINT_SETTINGS[key], ...(source[key] as object) });
    return parsed.success ? (parsed.data as PrintSettings[K]) : DEFAULT_PRINT_SETTINGS[key];
  };
  return { shop: read('shop'), invoice: read('invoice'), receipt: read('receipt'), slip: read('slip'), label: read('label') };
}
