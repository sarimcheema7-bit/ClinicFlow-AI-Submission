// Resolve dates against the clinic calendar instead of the browser timezone.
import { day } from "./domain.js";
const weekdays = [
  ["sunday", "اتوار", "itwar"],
  ["monday", "پیر", "peer"],
  ["tuesday", "منگل", "mangal"],
  ["wednesday", "بدھ", "budh"],
  ["thursday", "جمعرات", "jumerat", "jumeraat"],
  ["friday", "جمعہ", "jumma", "juma"],
  ["saturday", "ہفتہ", "hafta"],
];
export function requestedDate(message, today = day()) {
  const iso = message.match(/\b\d{4}-\d\d-\d\d\b/)?.[0];
  if (iso) {
    const time = Date.parse(iso + "T00:00Z");
    return Number.isFinite(time) &&
      new Date(time).toISOString().slice(0, 10) === iso
      ? iso
      : null;
  }
  const normalized = message
    .toLowerCase()
    .replace(/[^\p{L}\p{M}]+/gu, " ")
    .trim();
  const words = new Set(normalized.split(" "));
  const has = (...arr) => arr.some((s) => words.has(s));
  const add = (n) =>
    new Date(Date.parse(today + "T00:00Z") + 86400000 * n)
      .toISOString()
      .slice(0, 10);
  if (
    normalized.includes("day after tomorrow") ||
    has("پرسوں", "parson", "parso")
  )
    return add(2);
  if (has("today", "آج", "aaj")) return today;
  if (has("tomorrow", "کل", "kal")) return add(1);
  const target = weekdays.findIndex((a) => has(...a));
  if (target !== -1)
    return add((target - new Date(today + "T00:00Z").getUTCDay() + 7) % 7 || 7);
  if (
    /\d[\/-]\d/.test(message) ||
    normalized.includes("next week") ||
    has("yesterday")
  )
    return null;
  return add(1);
}
