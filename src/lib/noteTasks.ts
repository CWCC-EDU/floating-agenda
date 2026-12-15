import type { QuickTaskDraft } from '../types';
import { addDays, fromDateKey, toDateKey } from './date';
import { isDateKey } from './recurrence';
import { clockTime } from './taskTime';

const FULL_DATE = /(?<!\d)(\d{4})\s*[-/.年]\s*(\d{1,2})\s*[-/.月]\s*(\d{1,2})(?:日|号)?(?!\d)/;
// Reject decimals (3.5小时), versions (1.6.3) and measurements (3.5mm) before reading M.D / M/D as a date.
const SHORT_DATE = /(?<![\d:./])(\d{1,2})\s*([/.月])\s*(\d{1,2})(?:日|号)?(?![\d日号/]|\.\d|\s*[A-Za-z%％‰]|\s*(?:个?小时|分钟|秒钟|秒|毫秒|倍|万|亿|千克|公斤|毫克|厘米|毫米|微米|公里|千米|毫升|英寸|个月|元|块|度|岁|天|寸|米|克|斤|升))/;
const RELATIVE_DATE = /大后天|后天|明天|今天|昨天|今晚|明晚|今早|明早|昨晚/;
const WEEKDAY = /(?:下|本|这)?(?:周|星期|礼拜)[一二三四五六日天]/;
const RELATIVE_DAYS: Record<string, number> = { 大后天: 3, 后天: 2, 明天: 1, 今天: 0, 昨天: -1, 今晚: 0, 明晚: 1, 今早: 0, 明早: 1, 昨晚: -1 };
const RELATIVE_PERIOD: Record<string, 'am' | 'pm'> = { 今晚: 'pm', 明晚: 'pm', 今早: 'am', 明早: 'am', 昨晚: 'pm' };
const PERIOD_WORDS = '凌晨|早上|上午|中午|下午|傍晚|晚上|今晚|明晚|今早|明早|昨晚';
const PERIOD = new RegExp(`^(${PERIOD_WORDS})\\s*`);
const TIME = new RegExp(`(?<![\\d:])(?:${PERIOD_WORDS})?\\s*\\d{1,2}(?::\\d{2}|(?:点|时)(?:半|\\d{1,2}分?)?|(?:\\s*[ap]m\\b))(?:\\s*[ap]m\\b)?(?![\\d:])`, 'i');
const RANGE = /^\s*(?:[-–—~～至到]|to\b)\s*(?:(次日)\s*)?/i;
const SHORT_TIME_RANGE = new RegExp(`(?<![\\d:])((?:${PERIOD_WORDS})?\\s*\\d{1,2})\\s*(?:[-–—~～至到]|to\\b)\\s*(?:次日\\s*)?((?:${PERIOD_WORDS})?\\s*\\d{1,2}(?:点|时)(?:半|\\d{1,2}分?)?)(?![\\d:])`, 'i');
const PREFIX = /^\s*(?:[-*•·☐☑]\s*|\d+[、.)]\s+)/;
const EDGES = /^[\s:：,，、;；\-–—~～(（［[【）)\]］】]+|[\s:：,，、;；\-–—~～(（［[【）)\]］】]+$/g;

interface DateMatch {
  key: string;
  match: RegExpExecArray;
  period?: 'am' | 'pm';
}

function dateAt(text: string, today: string): DateMatch | null {
  const full = FULL_DATE.exec(text);
  const short = full ? null : SHORT_DATE.exec(text);
  if (full || short) {
    const key = full
      ? full[1] + '-' + full[2].padStart(2, '0') + '-' + full[3].padStart(2, '0')
      : today.slice(0, 4) + '-' + short![1].padStart(2, '0') + '-' + short![3].padStart(2, '0');
    return isDateKey(key) ? { key, match: (full || short) as RegExpExecArray } : null;
  }
  const relative = RELATIVE_DATE.exec(text);
  if (relative) return { key: addDays(today, RELATIVE_DAYS[relative[0]]), match: relative, period: RELATIVE_PERIOD[relative[0]] };
  const weekday = WEEKDAY.exec(text);
  if (!weekday) return null;
  const day = '一二三四五六日'.indexOf(weekday[0].at(-1)!.replace('天', '日'));
  const todayIndex = (fromDateKey(today).getDay() + 6) % 7;
  const delta = day - todayIndex;
  const offset = weekday[0].startsWith('下') ? delta + 7 : /^[本这]/.test(weekday[0]) ? delta : (delta + 7) % 7;
  return { key: addDays(today, offset), match: weekday };
}

const CN_DIGITS: Record<string, number> = { 零: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
const CN_HOUR = '[零一二两三四五六七八九十]{1,3}';
const CN_RANGE = new RegExp(`(${CN_HOUR})\\s*([点时])(半)?\\s*(到|至|[-–—~～])\\s*(${CN_HOUR})\\s*([点时])(半)?`, 'g');
const CN_WITH_PERIOD = new RegExp(`(${PERIOD_WORDS})\\s*(${CN_HOUR})\\s*([点时])\\s*(半|${CN_HOUR}\\s*分)?`, 'g');
const CN_EXPLICIT = new RegExp(`(?<![零一二两三四五六七八九十\\d])(${CN_HOUR})\\s*([点时])\\s*(半|钟|${CN_HOUR}\\s*分)`, 'g');

function cnNumberValue(text: string): number | null {
  if (/^零[一二三四五六七八九]$/.test(text)) return CN_DIGITS[text[1]];
  if (text.includes('十')) {
    const [tens, ones, ...rest] = text.split('十');
    if (rest.length || tens.length > 1 || ones.length > 1) return null;
    const tensValue = tens === '' ? 1 : CN_DIGITS[tens];
    const onesValue = ones === '' ? 0 : CN_DIGITS[ones];
    return tensValue === undefined || onesValue === undefined ? null : tensValue * 10 + onesValue;
  }
  return text.length === 1 && CN_DIGITS[text] !== undefined ? CN_DIGITS[text] : null;
}

function convertCnClock(hourText: string, unit: string, tail: string): string | null {
  const hour = cnNumberValue(hourText);
  if (hour === null || hour > 23) return null;
  if (!tail) return `${hour}${unit}`;
  if (tail === '半') return `${hour}${unit}半`;
  if (tail === '钟') return `${hour}${unit}`;
  const minute = cnNumberValue(tail.replace(/\s+/g, '').replace(/分$/, ''));
  if (minute === null || minute > 59) return null;
  return `${hour}${unit}${minute}分`;
}

function normalizeSpokenTimes(text: string): string {
  return text
    .replace(CN_RANGE, (whole, h1, u1, half1, sep, h2, u2, half2) => {
      const first = convertCnClock(h1, u1, half1 ?? '');
      const second = convertCnClock(h2, u2, half2 ?? '');
      return first && second ? `${first}${sep}${second}` : whole;
    })
    .replace(CN_WITH_PERIOD, (whole, period, hour, unit, tail) => {
      const clock = convertCnClock(hour, unit, tail ?? '');
      return clock ? `${period}${clock}` : whole;
    })
    .replace(CN_EXPLICIT, (whole, hour, unit, tail) => convertCnClock(hour, unit, tail) ?? whole);
}

function parseTime(value: string, hint?: 'am' | 'pm') {
  let text = value.trim();
  const period = PERIOD.exec(text)?.[1];
  const suffix = /[ap]m$/i.exec(text)?.[0].toLowerCase();
  text = text.replace(PERIOD, '').replace(/\s*[ap]m$/i, '').trim();
  const match = /^(\d{1,2})(?::(\d{2})|(?:点|时)(?:(半)|(\d{1,2})分?)?)?$/.exec(text);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = match[3] ? 30 : Number(match[2] ?? match[4] ?? 0);
  if (hour > 23 || minute > 59 || (suffix && (hour < 1 || hour > 12))) return null;
  const meridiem =
    suffix ||
    (period && /下午|傍晚|晚上|今晚|明晚/.test(period) ? 'pm' : period && 'am') ||
    (hint === 'pm' && hour >= 6 && hour < 12 ? 'pm' : hint === 'am' && hour < 12 ? 'am' : undefined);
  return { hour, minute, meridiem };
}

function timeAt(text: string, hint?: 'am' | 'pm') {
  const shorthand = SHORT_TIME_RANGE.exec(text);
  const time = TIME.exec(text);
  if (shorthand && (!time || shorthand.index <= time.index)) {
    return range(shorthand[1], shorthand[2], shorthand.index, shorthand[0].length, false, hint);
  }
  if (!time) return null;
  const endOfFirst = time.index + time[0].length;
  const separator = RANGE.exec(text.slice(endOfFirst));
  if (separator) {
    const offset = endOfFirst + separator[0].length;
    const ending = TIME.exec(text.slice(offset));
    if (ending?.index === 0) return range(time[0], ending[0], time.index, offset + ending[0].length - time.index, Boolean(separator[1]), hint);
  }
  return range(time[0], '', time.index, time[0].length, false, hint);
}

function range(first: string, second: string, index: number, length: number, nextDay = false, hint?: 'am' | 'pm') {
  const start = parseTime(first, hint);
  const end = second ? parseTime(second) : null;
  if (!start || (second && !end)) return null;
  const minutes = (hour: number, minute: number, meridiem?: string) =>
    ((meridiem && hour <= 12 ? hour % 12 + (meridiem === 'pm' ? 12 : 0) : hour) * 60 + minute);
  const time = clockTime(minutes(start.hour, start.minute, start.meridiem || end?.meridiem || undefined));
  const endTime = end ? clockTime(minutes(end.hour, end.minute, end.meridiem || (!nextDay ? start.meridiem || undefined : undefined))) : undefined;
  return endTime === time ? null : { time, endTime, index, length };
}

export function extractNoteTasks(text: string, today = toDateKey(), byLine = true): QuickTaskDraft[] {
  let date = today;
  const drafts: QuickTaskDraft[] = [];
  const lines = byLine ? text.split(/\r?\n/) : [text.replace(/\s*\r?\n\s*/g, ' ')];
  for (const line of lines) {
    let title = normalizeSpokenTimes(line.normalize('NFKC').replace(PREFIX, '').trim());
    if (!title) continue;
    const dateMatch = dateAt(title, today);
    if (dateMatch) {
      date = dateMatch.key;
      const { index, 0: token } = dateMatch.match;
      title = title.slice(0, index) + ' ' + title.slice(index + token.length);
    }
    const time = timeAt(title, dateMatch?.period);
    if (time) title = title.slice(0, time.index) + ' ' + title.slice(time.index + time.length);
    title = title.replace(EDGES, '').replace(/\s{2,}/g, ' ').trim();
    if (title) drafts.push({ title, date, time: time?.time ?? '', endTime: time?.endTime, repeat: 'none' });
  }
  return drafts;
}
