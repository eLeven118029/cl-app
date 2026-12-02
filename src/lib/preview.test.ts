import { describe, expect, it } from 'vitest';
import { isCustomTitle, nameList, previewText } from './preview';

describe('link preview text', () => {
  it('lists a few names then counts the rest', () => {
    expect(nameList(['A', 'B'])).toBe('A, B');
    expect(nameList(['A', 'B', 'C', 'D'], 2)).toBe('A, B và 2 người khác');
  });
  it('falls back to the app blurb for a dead link', () => {
    expect(previewText(null).title).toBe('CL');
  });
  it('vote: names the busiest day and says when closed', () => {
    const t = previewText({ kind: 'v', team: { name: 'T', avatar: null }, title: 'Tuần sau?', closed: true, voters: 3,
      options: [{ label: 'Thứ 2, 07/12', count: 1 }, { label: 'Thứ 4, 09/12', count: 3 }] });
    expect(t.title).toBe('Tuần sau? (đã đóng)');
    expect(t.description).toContain('Đông nhất: Thứ 4, 09/12');
    expect(t.description).not.toContain('Bấm để chọn');
  });
  it('session: auto names like "Tối thứ 5" are not custom titles', () => {
    expect(isCustomTitle('Tối thứ 5')).toBe(false);
    expect(isCustomTitle('Sáng Chủ nhật')).toBe(false);
    expect(isCustomTitle('Giao lưu cuối năm')).toBe(true);
  });
  it('session: no money estimate once it is not open', () => {
    const t = previewText({ kind: 'b', team: { name: 'T', avatar: null }, title: 'Tối thứ 7', custom: false, date: 'Thứ 7, 12/12', time: '', when: 'Thứ 7, 12/12', venue: null, status: 'closed', names: ['A'], est: 0 });
    expect(t.description).not.toContain('Tạm tính');
  });
});
