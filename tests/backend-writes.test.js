import { describe, expect, it } from 'vitest';
import { eventRow, loadBackend } from './fakeGas';

const DAY = '2027/8/10';
const event = (name) => JSON.stringify({ date: DAY, name, tripId: 'trip-a' });

describe('changes run one at a time', () => {
    const changes = {
        get: {
            updateEvent: { date: DAY, name: '海', field: 'memo', value: 'x' },
            fixTimeData: {},
            uploadEvents: { data: `date,type,category,name\n${DAY},activity,activity,海`, tripId: 'trip-a' },
            updatePackingItem: { id: '', name: '水着' },
            deletePackingItem: { id: 'p1' },
            batchUpdatePackingItems: { items: '[]' },
            batchUpdateEvents: { updates: '[]' },
            addEvent: { eventData: event('山') },
            deleteEvent: { date: DAY, eventId: '海' },
            deleteEventsByDate: { date: DAY },
            moveEvent: { eventData: JSON.stringify({ originalDate: DAY, eventId: '海', newDate: '2027/8/11' }) },
        },
        post: {
            batchUpdateEvents: { updates: '[]' },
            addEvent: { eventData: event('山') },
            batchUpdatePackingItems: { items: '[]' },
            uploadEvents: { data: `date,type,category,name\n${DAY},activity,activity,海`, tripId: 'trip-a' },
            saveTrip: { trip: JSON.stringify({ title: '沖縄' }) },
            deleteTrip: { id: 'trip-a' },
            renameDates: { tripId: 'trip-a', changes: '[]' },
        },
    };
    const cases = Object.entries(changes).flatMap(([method, actions]) =>
        Object.entries(actions).map(([action, params]) => [method, action, params]));

    it.each(cases)('%s %s takes the lock and gives it back', (method, action, params) => {
        const app = loadBackend({ events: [eventRow(DAY, '海')], packing: [['p1', '帽子', 'clothing', false, '', false, '']] });
        app[method]({ action, ...params });
        expect(app.lock).toMatchObject({ uses: 1, held: false });
    });

    it('changes nothing and says so when the sheet stays busy', () => {
        const app = loadBackend({ events: [eventRow(DAY, '海')] });
        app.lock.busy = true;
        const res = app.get({ action: 'deleteEvent', date: DAY, eventId: '海' });
        expect(res.status).toBe('error');
        expect(app.names()).toEqual(['海']);
    });

    it('gives the lock back after a failure', () => {
        const app = loadBackend();
        expect(app.post({ action: 'addEvent', eventData: '{broken' }).status).toBe('error');
        expect(app.lock.held).toBe(false);
    });

    it('gives the lock back when the sheet cannot be written', () => {
        const app = loadBackend({ events: [eventRow(DAY, '海')], onFlush: () => { throw new Error('Service error'); } });
        expect(app.get({ action: 'deleteEvent', date: DAY, eventId: '海' }).status).toBe('error');
        expect(app.lock.held).toBe(false);
    });

    it('reads without the lock', () => {
        const app = loadBackend({ events: [eventRow(DAY, '海')] });
        app.lock.busy = true;
        expect(app.get({ action: 'getData' }).data.days).toHaveLength(1);
        expect(app.get({ action: 'getPackingList' }).status).toBe('success');
    });
});

describe('itinerary cache', () => {
    const shown = (app) => app.get({ action: 'getData' }).data.days.flatMap((d) => d.events.map((e) => e.name));

    it('is used until something changes', () => {
        const app = loadBackend({ events: [eventRow(DAY, '海')] });
        shown(app);
        app.sheets.events.rows[1][3] = 'シートを直接編集';
        expect(shown(app)).toEqual(['海']);
        app.post({ action: 'addEvent', eventData: event('山') });
        expect(shown(app)).toEqual(['シートを直接編集', '山']);
    });

    it('writes the rows out before announcing the change', () => {
        let app = null;
        let read = null;
        app = loadBackend({
            events: [eventRow(DAY, '海')],
            // A read that runs just before the rows are written out still sees the old ones.
            onFlush: () => {
                if (read) return;
                const { rows } = app.sheets.events;
                app.sheets.events.rows = [rows[0], eventRow(DAY, '海')];
                read = shown(app);
                app.sheets.events.rows = rows;
            },
        });
        app.get({ action: 'deleteEvent', date: DAY, eventId: '海' });
        expect(read).toEqual(['海']);
        expect(shown(app)).toEqual([]);
    });

    it('ignores a copy saved by a read that began before the change', () => {
        const app = loadBackend({ events: [eventRow(DAY, '海')] });
        shown(app);
        const [[key, stale]] = [...app.cache];
        app.get({ action: 'deleteEvent', date: DAY, eventId: '海' });
        app.cache.set(key, stale); // the slow read finishes last
        expect(shown(app)).toEqual([]);
    });
});
