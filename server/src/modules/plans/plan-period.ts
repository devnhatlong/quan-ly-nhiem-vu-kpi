/**
 * Kỳ kế hoạch: năm → quý → tháng → tuần (C1). Ngày là chuỗi YYYY-MM-DD theo
 * giờ nghiệp vụ; tính bằng Date UTC để không lệch múi giờ.
 *
 * Tuần theo ISO 8601 (thứ Hai → Chủ nhật). Tuần thuộc tháng / năm chứa ngày
 * thứ Năm của nó - tuần vắt qua hai tháng chỉ thuộc một kế hoạch tháng.
 */

export const PLAN_LEVELS = ['YEAR', 'QUARTER', 'MONTH', 'WEEK'] as const;
export type PlanLevel = (typeof PLAN_LEVELS)[number];

export const PLAN_LEVEL_LABELS: Record<PlanLevel, string> = {
  YEAR: 'Năm',
  QUARTER: 'Quý',
  MONTH: 'Tháng',
  WEEK: 'Tuần',
};

export type PlanPeriod = { level: PlanLevel; year: number; period: number };

const DAY = 86_400_000;
const ROMAN = ['', 'I', 'II', 'III', 'IV'];

function utc(y: number, m: number, d: number) {
  return new Date(Date.UTC(y, m - 1, d));
}

export function toYmd(date: Date) {
  return date.toISOString().slice(0, 10);
}

function parseYmd(ymd: string) {
  const [y, m, d] = ymd.split('-').map(Number);
  return utc(y, m, d);
}

/** Thứ Hai của tuần ISO số `week` trong năm ISO `year`. */
function isoWeekMonday(year: number, week: number) {
  const jan4 = utc(year, 1, 4);
  const dow = (jan4.getUTCDay() + 6) % 7; // 0 = thứ Hai
  return new Date(jan4.getTime() - dow * DAY + (week - 1) * 7 * DAY);
}

export function isoWeeksInYear(year: number) {
  return isoWeekOf(toYmd(utc(year, 12, 28))).period;
}

/** Tuần ISO chứa ngày `ymd`. */
export function isoWeekOf(ymd: string): PlanPeriod {
  const date = parseYmd(ymd);
  const dow = (date.getUTCDay() + 6) % 7;
  const thursday = new Date(date.getTime() + (3 - dow) * DAY);
  const year = thursday.getUTCFullYear();
  const week =
    Math.floor((thursday.getTime() - utc(year, 1, 1).getTime()) / DAY / 7) + 1;
  return { level: 'WEEK', year, period: week };
}

export function periodCount(level: PlanLevel, year: number) {
  switch (level) {
    case 'YEAR':
      return 1;
    case 'QUARTER':
      return 4;
    case 'MONTH':
      return 12;
    default:
      return isoWeeksInYear(year);
  }
}

export function isValidPeriod(p: PlanPeriod) {
  if (p.level === 'YEAR') return p.period === 0;
  return (
    Number.isInteger(p.period) &&
    p.period >= 1 &&
    p.period <= periodCount(p.level, p.year)
  );
}

export function periodRange(p: PlanPeriod): { start: string; end: string } {
  switch (p.level) {
    case 'YEAR':
      return { start: `${p.year}-01-01`, end: `${p.year}-12-31` };
    case 'QUARTER': {
      const m = (p.period - 1) * 3 + 1;
      return {
        start: toYmd(utc(p.year, m, 1)),
        end: toYmd(utc(p.year, m + 3, 0)),
      };
    }
    case 'MONTH':
      return {
        start: toYmd(utc(p.year, p.period, 1)),
        end: toYmd(utc(p.year, p.period + 1, 0)),
      };
    default: {
      const monday = isoWeekMonday(p.year, p.period);
      return {
        start: toYmd(monday),
        end: toYmd(new Date(monday.getTime() + 6 * DAY)),
      };
    }
  }
}

/** Kỳ cấp trên trực tiếp (tuần → tháng chứa thứ Năm của tuần). */
export function parentPeriod(p: PlanPeriod): PlanPeriod | null {
  switch (p.level) {
    case 'YEAR':
      return null;
    case 'QUARTER':
      return { level: 'YEAR', year: p.year, period: 0 };
    case 'MONTH':
      return {
        level: 'QUARTER',
        year: p.year,
        period: Math.ceil(p.period / 3),
      };
    default: {
      const thursday = new Date(
        isoWeekMonday(p.year, p.period).getTime() + 3 * DAY,
      );
      return {
        level: 'MONTH',
        year: thursday.getUTCFullYear(),
        period: thursday.getUTCMonth() + 1,
      };
    }
  }
}

/** Kỳ liền trước cùng cấp. */
export function previousPeriod(p: PlanPeriod): PlanPeriod {
  if (p.level === 'YEAR') return { ...p, year: p.year - 1 };
  if (p.period > 1) return { ...p, period: p.period - 1 };
  const year = p.year - 1;
  return { level: p.level, year, period: periodCount(p.level, year) };
}

export function nextPeriod(p: PlanPeriod): PlanPeriod {
  if (p.level === 'YEAR') return { ...p, year: p.year + 1 };
  if (p.period < periodCount(p.level, p.year))
    return { ...p, period: p.period + 1 };
  return { level: p.level, year: p.year + 1, period: 1 };
}

/** VD KH-2026, KH-2026-Q1, KH-2026-T03, KH-2026-W05. */
export function periodCode(p: PlanPeriod) {
  const pad = (n: number) => String(n).padStart(2, '0');
  switch (p.level) {
    case 'YEAR':
      return `KH-${p.year}`;
    case 'QUARTER':
      return `KH-${p.year}-Q${p.period}`;
    case 'MONTH':
      return `KH-${p.year}-T${pad(p.period)}`;
    default:
      return `KH-${p.year}-W${pad(p.period)}`;
  }
}

export function periodLabel(p: PlanPeriod) {
  switch (p.level) {
    case 'YEAR':
      return `năm ${p.year}`;
    case 'QUARTER':
      return `quý ${ROMAN[p.period]}/${p.year}`;
    case 'MONTH':
      return `tháng ${p.period}/${p.year}`;
    default: {
      const { start, end } = periodRange(p);
      const dm = (ymd: string) => `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}`;
      return `tuần ${p.period}/${p.year} (${dm(start)}–${dm(end)})`;
    }
  }
}

/** Kỳ đang diễn ra của một cấp tại ngày `ymd`. */
export function periodAt(level: PlanLevel, ymd: string): PlanPeriod {
  const [y, m] = ymd.split('-').map(Number);
  switch (level) {
    case 'YEAR':
      return { level, year: y, period: 0 };
    case 'QUARTER':
      return { level, year: y, period: Math.ceil(m / 3) };
    case 'MONTH':
      return { level, year: y, period: m };
    default:
      return isoWeekOf(ymd);
  }
}
