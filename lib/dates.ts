export function todayISO(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function sinVencimiento(value: string) {
  return value.trim().toUpperCase() === "N/A";
}

export function isISODate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

export function addDays(iso: string, days: number) {
  const [year, month, day] = iso.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  date.setDate(date.getDate() + days);
  return todayISO(date);
}

export function daysUntil(iso: string, today = todayISO()) {
  const [year, month, day] = iso.split("-").map(Number);
  const [ty, tm, td] = today.split("-").map(Number);
  const target = Date.UTC(year, month - 1, day);
  const current = Date.UTC(ty, tm - 1, td);
  return Math.round((target - current) / 86400000);
}

export function daysAgoISO(days: number) {
  const date = new Date();
  date.setDate(date.getDate() - days);
  date.setHours(8, 15, 0, 0);
  return date.toISOString();
}
