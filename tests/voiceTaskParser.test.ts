import { describe, expect, it } from 'vitest';
import { parseQuickTaskCommand } from '../src/shared/voiceTaskParser';

describe('parseQuickTaskCommand', () => {
  const fixedNow = new Date(2026, 4, 10, 9, 0, 0).getTime(); // May 10, 2026 09:00

  it('parses German natural-language command with morgen, time, and priority', () => {
    const res = parseQuickTaskCommand(
      'Erstelle Aufgabe Zahnarzt anrufen morgen um 14:30 wichtig',
      fixedNow
    );
    expect(res.title).toContain('Zahnarzt anrufen');
    expect(res.isImportant).toBe(true);
    expect(res.dueDateMillis).not.toBeNull();
    const due = new Date(res.dueDateMillis!);
    expect(due.getDate()).toBe(11);
    expect(due.getHours()).toBe(14);
    expect(due.getMinutes()).toBe(30);
  });

  it('parses English urgent task for today', () => {
    const res = parseQuickTaskCommand('Add task Send tax report today at 17 urgent', fixedNow);
    expect(res.isImportant).toBe(true);
    expect(res.isMyDay).toBe(true);
    const due = new Date(res.dueDateMillis!);
    expect(due.getDate()).toBe(10);
    expect(due.getHours()).toBe(17);
  });

  it('parses explicit dd.mm.yyyy dates', () => {
    const res = parseQuickTaskCommand('Steuererklärung einreichen 24.11.2026', fixedNow);
    const due = new Date(res.dueDateMillis!);
    expect(due.getFullYear()).toBe(2026);
    expect(due.getMonth()).toBe(10);
    expect(due.getDate()).toBe(24);
  });
});
