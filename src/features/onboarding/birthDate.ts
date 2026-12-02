export interface BirthDate {
  day: number;
  /** 1–12. */
  month: number;
  year: number;
}

export interface ParsedBirth {
  iso: string;
  age: number;
}

export const MIN_AGE = 4;
export const MAX_AGE = 110;

export const daysInMonth = (year: number, month: number): number => new Date(year, month, 0).getDate();

/** The years the wheel offers, oldest first, so scrolling down moves toward today. */
export function birthYears(now = new Date()): number[] {
  const last = now.getFullYear() - MIN_AGE;
  return Array.from({ length: MAX_AGE - MIN_AGE + 1 }, (_, index) => last - (MAX_AGE - MIN_AGE) + index);
}

/** Where the wheels start before the learner turns them. */
export const defaultBirth = (now = new Date()): BirthDate => ({ day: 1, month: 1, year: now.getFullYear() - 18 });

/** Keeps the day inside the month, e.g. 31 → 30 when April is picked, 29 → 28 outside leap years. */
export const clampBirth = ({ day, month, year }: BirthDate): BirthDate => ({ day: Math.min(day, daysInMonth(year, month)), month, year });

/** Returns null unless it is a real calendar date with a plausible age. */
export function parseBirth({ day, month, year }: BirthDate, now = new Date()): ParsedBirth | null {
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;

  let age = now.getFullYear() - year;
  if (now.getMonth() < month - 1 || (now.getMonth() === month - 1 && now.getDate() < day)) age -= 1;
  if (age < MIN_AGE || age > MAX_AGE) return null;

  const pad = (value: number) => `${value}`.padStart(2, '0');
  return { iso: `${year}-${pad(month)}-${pad(day)}`, age };
}

/** "2001-06-15" → the wheels' value; null for an empty or malformed date. */
export function birthFromIso(iso: string | null): BirthDate | null {
  const match = iso?.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const value = { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
  return parseBirth(value) ? value : null;
}
