import { describe, expect, it } from 'vitest';
import { parseChecklist, segmentsOf, segmentStates } from './statusModel';

describe('segmentStates', () => {
  it('marks earlier segments done and the stage current', () => {
    expect(segmentStates('Implementing')).toEqual([
      'done',
      'done',
      'done',
      'current',
      'pending',
      'pending',
      'pending',
    ]);
  });

  it('keeps spec and plan current together while the task waits for approval', () => {
    expect(segmentStates('Spec Review')).toEqual([
      'done',
      'current',
      'current',
      'pending',
      'pending',
      'pending',
      'pending',
    ]);
  });

  it('finishes every segment when done and has no current one when halted', () => {
    expect(segmentStates('Done').every((state) => state === 'done')).toBe(true);
    expect(segmentStates('Failed').every((state) => state === 'pending')).toBe(true);
  });
});

describe('segmentStates for a research task (RT-16)', () => {
  it('has only Intake, Researching and Done', () => {
    expect(segmentsOf('research')).toEqual(['Intake', 'Researching', 'Done']);
    expect(segmentsOf('research').join(' ')).not.toMatch(/spec|plan|pr\b|verify|review/i);
  });

  it('shows the Context stage as the current Researching segment', () => {
    expect(segmentStates('Intake', 'research')).toEqual(['current', 'pending', 'pending']);
    expect(segmentStates('Context', 'research')).toEqual(['done', 'current', 'pending']);
    expect(segmentStates('Done', 'research')).toEqual(['done', 'done', 'done']);
    expect(segmentStates('Blocked', 'research')).toEqual(['pending', 'pending', 'pending']);
  });
});

describe('parseChecklist', () => {
  it('reads checked and unchecked items and ignores other lines', () => {
    const items = parseChecklist('# Tasks\n- [x] Add route\n- [ ] Add test\n* [X] Docs\ntext');
    expect(items).toEqual([
      { text: 'Add route', done: true },
      { text: 'Add test', done: false },
      { text: 'Docs', done: true },
    ]);
  });

  it('is empty without a file', () => {
    expect(parseChecklist(null)).toEqual([]);
  });
});
