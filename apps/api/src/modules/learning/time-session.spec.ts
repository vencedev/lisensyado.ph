import { describe, expect, it } from 'vitest';
import {
  computeHeartbeatDeltaSeconds,
  isSameActivity,
} from './time-session.service.js';

describe('computeHeartbeatDeltaSeconds', () => {
  it('computes server-observed interval within timeout', () => {
    const start = new Date('2026-12-19T01:00:00.000Z');
    const now = new Date('2026-12-19T01:00:35.000Z');
    expect(computeHeartbeatDeltaSeconds(start, now, 150)).toEqual({
      deltaSeconds: 35,
      timedOut: false,
    });
  });

  it('marks session timed out when delta exceeds heartbeat timeout', () => {
    const start = new Date('2026-12-19T01:00:00.000Z');
    const now = new Date('2026-12-19T01:03:00.000Z');
    expect(computeHeartbeatDeltaSeconds(start, now, 150)).toEqual({
      deltaSeconds: 0,
      timedOut: true,
    });
  });

  it('returns zero for negative or sub-second deltas (clock skew / duplicate)', () => {
    const start = new Date('2026-12-19T01:00:10.000Z');
    const earlier = new Date('2026-12-19T01:00:05.000Z');
    const sameSec = new Date('2026-12-19T01:00:10.500Z');
    expect(computeHeartbeatDeltaSeconds(start, earlier, 150)).toEqual({
      deltaSeconds: 0,
      timedOut: false,
    });
    expect(computeHeartbeatDeltaSeconds(start, sameSec, 150)).toEqual({
      deltaSeconds: 0,
      timedOut: false,
    });
  });
});

describe('isSameActivity', () => {
  it('matches identical program, subject, lesson, activity type, and activity id', () => {
    expect(
      isSameActivity(
        {
          programId: 'p1',
          subjectId: 's1',
          lessonId: 'l1',
          activityType: 'lesson',
          activityId: null,
        },
        {
          programId: 'p1',
          subjectId: 's1',
          lessonId: 'l1',
          activityType: 'lesson',
        },
      ),
    ).toBe(true);
  });

  it('detects when subject or activity type differs', () => {
    expect(
      isSameActivity(
        {
          programId: 'p1',
          subjectId: 's1',
          lessonId: 'l1',
          activityType: 'lesson',
          activityId: null,
        },
        {
          programId: 'p1',
          subjectId: 's2',
          lessonId: 'l1',
          activityType: 'lesson',
        },
      ),
    ).toBe(false);
    expect(
      isSameActivity(
        {
          programId: 'p1',
          subjectId: 's1',
          lessonId: 'l1',
          activityType: 'lesson',
          activityId: null,
        },
        {
          programId: 'p1',
          subjectId: 's1',
          lessonId: 'l1',
          activityType: 'flashcards',
        },
      ),
    ).toBe(false);
  });
});
