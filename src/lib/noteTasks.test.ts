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
});
