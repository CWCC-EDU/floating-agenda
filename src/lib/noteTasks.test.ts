import { describe, expect, it } from 'vitest';
import { extractNoteTasks } from './noteTasks';

const today = '2026-11-27';
describe('note tasks', () => {
  it('uses date headings, creates separate rows and recognizes clock ranges', () => {
    expect(extractNoteTasks('11月30日：\n1. 09:30–11:00 项目会\n2. 全天整理\n12/1 23:30 到 次日 01:00 值班', today))
      .toMatchObject([
        { title: '项目会', date: '2026-11-30', time: '09:30', endTime: '11:00' },
        { title: '全天整理', date: '2026-11-30', time: '' },
        { title: '值班', date: '2026-12-01', time: '23:30', endTime: '01:00' },
      ]);
  });
  it('recognizes fullwidth punctuation, relative days, weekdays and spoken ranges', () => {
    expect(extractNoteTasks('明天下午２点半到４点 做实验\n下周一 9-11点 看数据\n２０２７／１／２ 上午10:00整理', today))
      .toMatchObject([
        { title: '做实验', date: '2026-11-28', time: '14:30', endTime: '16:00' },
        { title: '看数据', date: '2026-11-30', time: '09:00', endTime: '11:00' },
        { title: '整理', date: '2027-01-02', time: '10:00' },
      ]);
  });
  it('supports one whole note, ignores date-only lines and keeps invalid tokens', () => {
    expect(extractNoteTasks('2026年12月2日 3:00 PM\n预演\n讨论', today, false))
      .toMatchObject([{ title: '预演 讨论', date: '2026-12-02', time: '15:00' }]);
    expect(extractNoteTasks('2026-12-02\n\n', today)).toEqual([]);
    expect(extractNoteTasks('2026-02-30 25:00 任务', today))
      .toMatchObject([{ title: '2026-02-30 25:00 任务', date: today, time: '' }]);
  });
  it('does not read decimals, versions or measurements as dates', () => {
    expect(extractNoteTasks('写3.5小时报告\n买3.5mm转接头\n更新到1.6.3版本\n等了3.5 小时', today))
      .toMatchObject([
        { title: '写3.5小时报告', date: today, time: '' },
        { title: '买3.5mm转接头', date: today, time: '' },
        { title: '更新到1.6.3版本', date: today, time: '' },
        { title: '等了3.5 小时', date: today, time: '' },
      ]);
    expect(extractNoteTasks('3.5 开会', today)).toMatchObject([{ title: '开会', date: '2026-03-05', time: '' }]);
  });
  it('uses today/tomorrow plus evening or morning hints from relative day-period words', () => {
    expect(extractNoteTasks('今晚8点跑数据\n明晚 9-11点 交周报\n今早7点半 跑步', today))
      .toMatchObject([
        { title: '跑数据', date: '2026-11-27', time: '20:00' },
        { title: '交周报', date: '2026-11-28', time: '21:00', endTime: '23:00' },
        { title: '跑步', date: '2026-11-27', time: '07:30' },
      ]);
    expect(extractNoteTasks('明早八点 做实验', today)).toMatchObject([{ title: '做实验', date: '2026-11-28', time: '08:00' }]);
    expect(extractNoteTasks('昨晚8点 复盘', today)).toMatchObject([{ title: '复盘', date: '2026-11-26', time: '20:00' }]);
    expect(extractNoteTasks('今晚2点 值班', today)).toMatchObject([{ title: '值班', date: '2026-11-27', time: '02:00' }]);
  });
  it('recognizes spoken Chinese numeral times only in clock-like context', () => {
    expect(extractNoteTasks('三点半 取快递', today)).toMatchObject([{ title: '取快递', date: today, time: '03:30' }]);
    expect(extractNoteTasks('下周三下午两点半 组会\n明天下午两点半到四点 做实验', today))
      .toMatchObject([
        { title: '组会', date: '2026-12-02', time: '14:30' },
        { title: '做实验', date: '2026-11-28', time: '14:30', endTime: '16:00' },
      ]);
    expect(extractNoteTasks('晚上十一点半 收数据', today)).toMatchObject([{ title: '收数据', date: today, time: '23:30' }]);
    expect(extractNoteTasks('讨论两点建议', today)).toMatchObject([{ title: '讨论两点建议', date: today, time: '' }]);
  });
});
