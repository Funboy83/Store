// Helpers for IMEI / serial numbers. Phones use a 15-digit IMEI; tablets,
// laptops and watches often only have a letters-and-digits serial number.

export const IMEI_OR_SERIAL_PATTERN = /^[A-Z0-9]{6,25}$/;

/** Uppercase and strip spaces, dashes and slashes, as scanners and people type them. */
export function normalizeImei(value: string | null | undefined): string {
  return (value ?? '').toUpperCase().replace(/[\s\-\/]/g, '');
}

export function isValidImeiOrSerial(value: string): boolean {
  return IMEI_OR_SERIAL_PATTERN.test(normalizeImei(value));
}

/**
 * Gets the IMEI/serial of an invoice line. New lines carry it in `imei`;
 * older lines only had it as the first part of the description ("IMEI - storage - color").
 */
export function imeiFromInvoiceItem(item: { imei?: string; description?: string; isCustom?: boolean }): string | undefined {
  if (item.imei) return item.imei;
  if (item.isCustom || !item.description) return undefined;
  const first = item.description.split(' - ')[0].trim();
  if (/\s/.test(first)) return undefined; // ordinary text such as "Screen repair"
  return isValidImeiOrSerial(first) ? normalizeImei(first) : undefined;
}

/** Splits a pasted or typed list of IMEIs/serials (spaces, commas or new lines) into clean codes. */
export function splitCodes(text: string): string[] {
  return [...new Set((text ?? '').split(/[\s,;]+/).map(normalizeImei).filter(isValidImeiOrSerial))];
}
