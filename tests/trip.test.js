import { describe, expect, it } from 'vitest';
import {
    buildDays, compareByTime, dayRoute, gapMinutes, isoDate, mapsDirectionsUrl, parseDurationText, resolveDates, rowHint,
    tripPhase,
} from '../frontend/src/lib/trip';

const resolved = (keys, today) => Object.fromEntries(Object.entries(resolveDates(keys, today)).map(([k, d]) => [k, isoDate(d)]));

describe('dates without a year', () => {
    it('runs across the new year', () => {
        expect(resolved(['1/2', '12/30'], new Date(2026, 11, 1))).toEqual({ '12/30': '2026-12-30', '1/2': '2027-01-02' });
    });

    it('keeps a recent trip in the past and moves an old one to next year', () => {
        expect(resolved(['8/10'], new Date(2026, 9, 1))['8/10']).toBe('2026-08-10');
        expect(resolved(['3/10'], new Date(2026, 9, 1))['3/10']).toBe('2027-03-10');
    });

    it('follows the dated days of the same trip', () => {
        expect(resolved(['2028/12/31', '1/1'], new Date(2026, 0, 1))['1/1']).toBe('2029-01-01');
    });
});

describe('days and phase', () => {
    const entry = (key, time) => ({ key, event: { id: `${key}-${time}`, time } });

    it('merges a legacy key and a dated key for the same day', () => {
        const days = buildDays([entry('8/10', '12:00'), entry('2027/8/10', '9:00')], new Date(2027, 6, 1));
        expect(days).toHaveLength(1);
        expect(days[0].date).toBe('2027/8/10');
        expect(days[0].events.map((e) => e.time)).toEqual(['9:00', '12:00']);
    });

    it('reports before, during and after', () => {
        const days = buildDays([entry('2027/8/10', '9:00'), entry('2027/8/12', '9:00')]);
        expect(tripPhase(days, new Date(2027, 7, 9, 23))).toMatchObject({ phase: 'before', daysUntil: 1 });
        expect(tripPhase(days, new Date(2027, 7, 11))).toMatchObject({ phase: 'during', dayNumber: 2, todayIndex: -1 });
        expect(tripPhase(days, new Date(2027, 7, 13))).toMatchObject({ phase: 'after', daysSince: 1 });
    });
});

describe('times and places', () => {
    it('puts events without a time last', () => {
        expect([{ time: '' }, { time: '10:00' }, { time: '9:00' }].sort(compareByTime).map((e) => e.time)).toEqual(['9:00', '10:00', '']);
    });

    it('measures gaps, including overnight', () => {
        expect(gapMinutes({ time: '9:00', endTime: '10:30' }, { time: '11:00' })).toBe(30);
        expect(gapMinutes({ time: '23:00' }, { time: '1:00' })).toBe(120);
        expect(gapMinutes({ time: '' }, { time: '1:00' })).toBeNull();
    });

    it('reads durations in Japanese and English', () => {
        expect(parseDurationText('1 時間 5 分')).toBe(65);
        expect(parseDurationText('2 hours 10 mins')).toBe(130);
        expect(parseDurationText('不明')).toBeNull();
    });

    it('drops repeated stops and builds a Maps link', () => {
        const stops = dayRoute([{ category: 'train', from: '那覇', to: '名護' }, { category: 'meal', name: '食堂', to: '名護' }], '宿');
        expect(stops).toEqual(['宿', '那覇', '名護']);
        expect(mapsDirectionsUrl(stops)).toContain('waypoints=');
    });

    it('reads the sheet row from current and old ids', () => {
        expect([rowHint('ev-7'), rowHint('e-0-1-5'), rowHint('tmp-1-1')]).toEqual([7, 7, undefined]);
    });
});
