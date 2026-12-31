export function parsePageNumber(value, maximum = 100_000) {
  if (typeof value !== "string" || !/^\d{1,8}$/.test(value)) return 1;
  const page = Number(value);
  if (!Number.isSafeInteger(page) || page < 1) return 1;
  return Math.min(page, maximum);
}
