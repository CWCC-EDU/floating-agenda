import type { QuickTaskDraft } from '../types';
import { addDays, fromDateKey, toDateKey } from './date';
import { isDateKey } from './recurrence';
import { clockTime } from './taskTime';

const FULL_DATE = /(?<!\d)(\d{4})\s*[-/.年]\s*(\d{1,2})\s*[-/.月]\s*(\d{1,2})(?:日|号)?(?!\d)/;
const SHORT_DATE = /(?<![\d:])(\d{1,2})\s*([/.月])\s*(\d{1,2})(?:日|号)?(?![\d日号])/;
const RELATIVE_DATE = /大后天|后天|明天|今天|昨天/;
const WEEKDAY = /(?:下|本|这)?(?:周|星期|礼拜)[一二三四五六日天]/;
const RELATIVE_DAYS: Record<string, number> = { 大后天: 3, 后天: 2, 明天: 1, 今天: 0, 昨天: -1 };
const PERIOD = /^(凌晨|早上|上午|中午|下午|傍晚|晚上)\s*/;
const TIME = /(?<![\d:])(?:凌晨|早上|上午|中午|下午|傍晚|晚上)?\s*\d{1,2}(?::\d{2}|(?:点|时)(?:半|\d{1,2}分?)?|(?:\s*[ap]m\b))(?:\s*[ap]m\b)?(?![\d:])/i;
const RANGE = /^\s*(?:[-–—~～至到]|to\b)\s*(?:(次日)\s*)?/i;
const SHORT_TIME_RANGE = /(?<![\d:])((?:凌晨|早上|上午|中午|下午|傍晚|晚上)?\s*\d{1,2})\s*(?:[-–—~～至到]|to\b)\s*(?:次日\s*)?((?:凌晨|早上|上午|中午|下午|傍晚|晚上)?\s*\d{1,2}(?:点|时)(?:半|\d{1,2}分?)?)(?![\d:])/i;
const PREFIX = /^\s*(?:[-*•·☐☑]\s*|\d+[、.)]\s+)/;
const EDGES = /^[\s:：,，、;；\-–—~～(（［[【）)\]］】]+|[\s:：,，、;；\-–—~～(（［[【）)\]］】]+$/g;

function dateAt(text: string, today: string) {
  const full = FULL_DATE.exec(text);
  const short = full ? null : SHORT_DATE.exec(text);
  if (full || short) {
    const key = full
      ? full[1] + '-' + full[2].padStart(2, '0') + '-' + full[3].padStart(2, '0')
      : today.slice(0, 4) + '-' + short![1].padStart(2, '0') + '-' + short![3].padStart(2, '0');
    return isDateKey(key) ? { key, match: (full || short) as RegExpExecArray } : null;
  }
  const relative = RELATIVE_DATE.exec(text);
  if (relative) return { key: addDays(today, RELATIVE_DAYS[relative[0]]), match: relative };
  const weekday = WEEKDAY.exec(text);
  if (!weekday) return null;
  const day = '一二三四五六日'.indexOf(weekday[0].at(-1)!.replace('天', '日'));
  const todayIndex = (fromDateKey(today).getDay() + 6) % 7;
  const delta = day - todayIndex;
  const offset = weekday[0].startsWith('下') ? delta + 7 : /^[本这]/.test(weekday[0]) ? delta : (delta + 7) % 7;
  return { key: addDays(today, offset), match: weekday };
}

function parseTime(value: string) {
  let text = value.trim();
  const period = PERIOD.exec(text)?.[1];
  const suffix = /[ap]m$/i.exec(text)?.[0].toLowerCase();
  text = text.replace(PERIOD, '').replace(/\s*[ap]m$/i, '').trim();
  const match = /^(\d{1,2})(?::(\d{2})|(?:点|时)(?:(半)|(\d{1,2})分?)?)?$/.exec(text);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = match[3] ? 30 : Number(match[2] ?? match[4] ?? 0);
  if (hour > 23 || minute > 59 || (suffix && (hour < 1 || hour > 12))) return null;
  const meridiem = suffix || (period && /下午|傍晚|晚上|中午/.test(period) ? 'pm' : period && 'am');
  return { hour, minute, meridiem };
}

function timeAt(text: string) {
  const shorthand = SHORT_TIME_RANGE.exec(text);
  const time = TIME.exec(text);
  if (shorthand && (!time || shorthand.index <= time.index)) {
    return range(shorthand[1], shorthand[2], shorthand.index, shorthand[0].length);
  }
  if (!time) return null;
  const endOfFirst = time.index + time[0].length;
  const separator = RANGE.exec(text.slice(endOfFirst));
  if (separator) {
    const offset = endOfFirst + separator[0].length;
    const ending = TIME.exec(text.slice(offset));
    if (ending?.index === 0) return range(time[0], ending[0], time.index, offset + ending[0].length - time.index, Boolean(separator[1]));
  }
  return range(time[0], '', time.index, time[0].length);
}

function range(first: string, second: string, index: number, length: number, nextDay = false) {
  const start = parseTime(first);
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
    let title = line.normalize('NFKC').replace(PREFIX, '').trim();
    if (!title) continue;
    const dateMatch = dateAt(title, today);
    if (dateMatch) {
      date = dateMatch.key;
      const { index, 0: token } = dateMatch.match;
      title = title.slice(0, index) + ' ' + title.slice(index + token.length);
    }
    const time = timeAt(title);
    if (time) title = title.slice(0, time.index) + ' ' + title.slice(time.index + time.length);
    title = title.replace(EDGES, '').replace(/\s{2,}/g, ' ').trim();
    if (title) drafts.push({ title, date, time: time?.time ?? '', endTime: time?.endTime, repeat: 'none' });
  }
  return drafts;
}
