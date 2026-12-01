export const FULL_MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

export const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

export const SHORT_WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

export const FULL_WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

export interface ParsedLocalDate {
  date: Date;
  year: number;
  month: number; // 1..12
  monthIndex: number; // 0..11
  day: number;
  ymd: string;
}

export const formatYmd = (dateObj: Date): string => {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, "0");
  const d = String(dateObj.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

const buildParsedLocalDate = (year: number, month1Based: number, day: number): ParsedLocalDate | null => {
  if (month1Based < 1 || month1Based > 12 || day < 1 || day > 31) return null;
  const dt = new Date(year, month1Based - 1, day);
  if (
    Number.isNaN(dt.getTime()) ||
    dt.getFullYear() !== year ||
    dt.getMonth() !== month1Based - 1 ||
    dt.getDate() !== day
  ) {
    return null;
  }
  return {
    date: dt,
    year,
    month: month1Based,
    monthIndex: month1Based - 1,
    day,
    ymd: `${year}-${String(month1Based).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
  };
};

/**
 * Timezone-safe calendar date parser.
 * - ISO timestamps with explicit timezone (Z or +/-HH:MM) convert to local calendar date.
 * - Plain YYYY-MM-DD (or YYYY-MM-DD HH:mm:ss) and DD/MM/YYYY parse directly into local parts.
 */
export const parseSafeLocalDate = (raw?: string | Date | null): ParsedLocalDate | null => {
  if (!raw) return null;

  if (raw instanceof Date) {
    if (Number.isNaN(raw.getTime())) return null;
    return buildParsedLocalDate(raw.getFullYear(), raw.getMonth() + 1, raw.getDate());
  }

  const str = String(raw).trim();
  if (!str) return null;

  // ISO timestamp with timezone (Z or +/-HH:MM)
  if (/T.*(Z|[+-]\d{2}:?\d{2})$/i.test(str)) {
    const parsed = new Date(str);
    if (!Number.isNaN(parsed.getTime())) {
      return buildParsedLocalDate(parsed.getFullYear(), parsed.getMonth() + 1, parsed.getDate());
    }
  }

  // Plain YYYY-MM-DD or YYYY-MM-DD HH:mm:ss / YYYY-MM-DDTHH:mm:ss (no tz)
  const ymdMatch = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:$|[\sT])/);
  if (ymdMatch) {
    return buildParsedLocalDate(Number(ymdMatch[1]), Number(ymdMatch[2]), Number(ymdMatch[3]));
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = str.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/);
  if (dmyMatch) {
    return buildParsedLocalDate(Number(dmyMatch[3]), Number(dmyMatch[2]), Number(dmyMatch[1]));
  }

  const parsed = new Date(str.replace(" ", "T"));
  if (!Number.isNaN(parsed.getTime())) {
    return buildParsedLocalDate(parsed.getFullYear(), parsed.getMonth() + 1, parsed.getDate());
  }

  return null;
};

/**
 * Parse a date/time string preserving time components for timestamps,
 * while avoiding UTC off-by-one shifts on date-only YYYY-MM-DD strings.
 */
export const parseLocalDateTime = (dateStr?: string | null): Date | null => {
  if (!dateStr) return null;
  const trimmed = String(dateStr).trim();
  if (!trimmed) return null;

  const dateOnlyMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dateOnlyMatch) {
    return new Date(Number(dateOnlyMatch[1]), Number(dateOnlyMatch[2]) - 1, Number(dateOnlyMatch[3]));
  }

  const normalized =
    trimmed.includes(" ") && !trimmed.includes("T") ? trimmed.replace(" ", "T") : trimmed;
  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

/**
 * Format date as "26 Nov 2026".
 */
export const formatDisplayDate = (
  raw?: string | Date | ParsedLocalDate | null,
  fallback = ""
): string => {
  if (!raw) return fallback;
  const parsed =
    typeof raw === "object" && !(raw instanceof Date) && "ymd" in raw
      ? raw
      : parseSafeLocalDate(raw);
  if (!parsed) return fallback;
  return `${String(parsed.day).padStart(2, "0")} ${SHORT_MONTHS[parsed.monthIndex]} ${parsed.year}`;
};

/**
 * Format date with short weekday, e.g. { date: "26 Nov 2026", weekday: "Thu" }.
 */
export const formatDisplayDateWithWeekday = (
  raw?: string | Date | null
): { date: string; weekday: string } => {
  const parsed = parseSafeLocalDate(raw);
  if (!parsed) return { date: "", weekday: "" };
  return {
    date: `${String(parsed.day).padStart(2, "0")} ${SHORT_MONTHS[parsed.monthIndex]} ${parsed.year}`,
    weekday: SHORT_WEEKDAYS[parsed.date.getDay()] || "",
  };
};

/**
 * Format date & time as "26 Nov 2026, 02:30 PM".
 */
export const formatDisplayDateTime = (raw?: string | null, fallback = "—"): string => {
  if (!raw) return fallback;
  const dt = parseLocalDateTime(raw);
  if (!dt) return fallback;
  const day = String(dt.getDate()).padStart(2, "0");
  const month = SHORT_MONTHS[dt.getMonth()];
  const year = dt.getFullYear();
  const timeStr = formatTime12h(`${dt.getHours()}:${String(dt.getMinutes()).padStart(2, "0")}`, true);
  return `${day} ${month} ${year}, ${timeStr}`;
};

/**
 * Format HH:mm or HH:mm:ss string to 12-hour display e.g. "02:30 PM".
 */
export const formatTime12h = (timeStr?: string | null, padHour = false): string => {
  if (!timeStr) return "";
  const parts = String(timeStr).trim().split(":");
  if (parts.length < 2) return String(timeStr).trim();
  const h = parseInt(parts[0], 10);
  const m = parts[1].slice(0, 2).padStart(2, "0");
  if (Number.isNaN(h)) return String(timeStr).trim();
  const suffix = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 || 12;
  const hStr = padHour && h12 < 10 ? `0${h12}` : String(h12);
  return `${hStr}:${m} ${suffix}`;
};

/**
 * Format a start/end 24h time range cleanly to 12-hour display.
 */
export const formatTimeRange = (startTime?: string | null, endTime?: string | null): string => {
  const start = formatTime12h(startTime, true);
  const end = formatTime12h(endTime, true);
  if (start && end) return `${start} - ${end}`;
  return start || end || "";
};

/**
 * Extract YYYY-MM-DD string from a raw date/timestamp for form inputs.
 */
export const extractYmd = (dateStr?: string | null): string => {
  if (!dateStr) return "";
  const dateOnly = String(dateStr).trim().split(/[T ]/)[0];
  return /^\d{4}-\d{2}-\d{2}$/.test(dateOnly) ? dateOnly : "";
};

/**
 * Validate a YYYY-MM-DD Date of Birth (between 1950 and today).
 */
export const isValidYmdDob = (value: string): boolean => {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return false;
  const year = parseInt(match[1], 10);
  const month = parseInt(match[2], 10);
  const day = parseInt(match[3], 10);
  const currentYear = new Date().getFullYear();
  if (year < 1950 || year > currentYear) return false;
  const parsed = buildParsedLocalDate(year, month, day);
  if (!parsed) return false;
  return parsed.date.getTime() <= Date.now();
};

/**
 * Chat list relative timestamp ("02:30 PM", "Yesterday", "26 Nov").
 */
export const formatRelativeChatTime = (timeStr?: string | null): string => {
  if (!timeStr) return "";
  const date = parseLocalDateTime(timeStr);
  if (!date) return "";

  const now = new Date();
  if (
    date.getDate() === now.getDate() &&
    date.getMonth() === now.getMonth() &&
    date.getFullYear() === now.getFullYear()
  ) {
    return formatTime12h(`${date.getHours()}:${String(date.getMinutes()).padStart(2, "0")}`, true);
  }

  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (
    date.getDate() === yesterday.getDate() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getFullYear() === yesterday.getFullYear()
  ) {
    return "Yesterday";
  }

  return `${SHORT_MONTHS[date.getMonth()]} ${date.getDate()}`;
};

/**
 * Chat message bubble time ("02:30 PM").
 */
export const formatBubbleTime = (timeStr?: string | null): string => {
  if (!timeStr) return "";
  const d = parseLocalDateTime(timeStr);
  if (!d) return "";
  return formatTime12h(`${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`, true);
};

/**
 * Grouping key for chat message date separator pills.
 */
export const getDateKey = (timeStr?: string | null): string => {
  if (!timeStr) return "";
  const d = parseLocalDateTime(timeStr);
  if (!d) return "";
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
};

/**
 * Label for chat date separator pills ("Today", "Yesterday", "26 Nov 2026").
 */
export const formatDateSeparatorLabel = (timeStr?: string | null): string => {
  if (!timeStr) return "";
  const d = parseLocalDateTime(timeStr);
  if (!d) return "";

  const now = new Date();
  if (
    d.getDate() === now.getDate() &&
    d.getMonth() === now.getMonth() &&
    d.getFullYear() === now.getFullYear()
  ) {
    return "Today";
  }

  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (
    d.getDate() === yesterday.getDate() &&
    d.getMonth() === yesterday.getMonth() &&
    d.getFullYear() === yesterday.getFullYear()
  ) {
    return "Yesterday";
  }

  return `${String(d.getDate()).padStart(2, "0")} ${SHORT_MONTHS[d.getMonth()]} ${d.getFullYear()}`;
};
