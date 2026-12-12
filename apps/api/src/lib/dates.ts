export function nowIso(): string {
  return new Date().toISOString();
}

export function todayDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function addDays(dateIso: string, days: number): string {
  const d = new Date(dateIso + (dateIso.length === 10 ? "T00:00:00.000Z" : ""));
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function addMonths(dateIso: string, months: number): string {
  const d = new Date(dateIso + (dateIso.length === 10 ? "T00:00:00.000Z" : ""));
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
}

export function isDateOnly(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value + "T00:00:00Z"));
}

export function daysBetween(fromIso: string, toIso: string): number {
  const a = Date.parse(fromIso.length === 10 ? fromIso + "T00:00:00Z" : fromIso);
  const b = Date.parse(toIso.length === 10 ? toIso + "T00:00:00Z" : toIso);
  return Math.floor((b - a) / 86_400_000);
}

export function isExpired(expiryDate: string, at = todayDate()): boolean {
  return expiryDate < at;
}
