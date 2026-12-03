// Office hours, always read in New Zealand time.
export type Hours = {
  enabled: boolean;
  start: string; // "08:30"
  end: string; // "17:30"
  days: number[]; // 0 = Sunday ... 6 = Saturday
  overrideUntil: string | null;
};

export const DEFAULT_HOURS: Hours = { enabled: true, start: "08:30", end: "17:30", days: [1, 2, 3, 4, 5], overrideUntil: null };
export const OVERRIDE_HOURS = 2;
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

type RoomHoursRow = {
  hours_enabled?: boolean | null;
  hours_start?: string | null;
  hours_end?: string | null;
  hours_days?: number[] | null;
  hours_override_until?: string | null;
};

export function hoursFromRow(r: RoomHoursRow | null | undefined): Hours {
  return {
    enabled: r?.hours_enabled ?? DEFAULT_HOURS.enabled,
    start: r?.hours_start ?? DEFAULT_HOURS.start,
    end: r?.hours_end ?? DEFAULT_HOURS.end,
    days: r?.hours_days ?? DEFAULT_HOURS.days,
    overrideUntil: r?.hours_override_until ?? null,
  };
}

export function parseClock(s: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h < 24 && min < 60 ? h * 60 + min : null;
}

function nz(d: Date): { day: number; minutes: number } {
  const parts = new Intl.DateTimeFormat("en-NZ", {
    timeZone: "Pacific/Auckland",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return { day: DAYS.indexOf(get("weekday")), minutes: Number(get("hour")) * 60 + Number(get("minute")) };
}

// Is the office open right now? Always true when office hours are switched off.
export function isOpen(h: Hours, at = new Date()): boolean {
  if (!h.enabled) return true;
  const { day, minutes } = nz(at);
  const start = parseClock(h.start) ?? 0;
  const end = parseClock(h.end) ?? 24 * 60;
  return h.days.includes(day) && minutes >= start && minutes < end;
}

// May the jukebox run now? Inside office hours, or inside an admin's out-of-hours override.
export function mayRun(h: Hours, at = new Date()): boolean {
  if (isOpen(h, at)) return true;
  return !!h.overrideUntil && new Date(h.overrideUntil).getTime() > at.getTime();
}

export function describeHours(h: Hours): string {
  if (!h.enabled) return "Office hours are off: the jukebox runs whenever it is switched on.";
  const days = h.days.length === 5 && [1, 2, 3, 4, 5].every((d) => h.days.includes(d)) ? "Mon–Fri" : h.days.map((d) => DAYS[d]).join(", ");
  return `${days}, ${h.start}–${h.end} NZ time`;
}
