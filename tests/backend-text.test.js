import { describe, expect, it } from 'vitest';
import { eventRow, loadBackend } from './fakeGas';

const DAY = '2027/8/10';
const TRICKY = ['0123456', '+81-90-1234-5678', '=SUM(A1)', '1/2', '10:30', 'TRUE', "'引用", '普通の文'];

describe('text stays as typed', () => {
    it.each(TRICKY)('event fields: %s', (text) => {
        const app = loadBackend({ events: [eventRow(DAY, '宿')] });
        const fields = { name: text, from: text, to: text, bookingRef: text, details: text };
        app.post({ action: 'addEvent', eventData: JSON.stringify({ date: DAY, tripId: 'trip-a', ...fields }) });
        app.post({
            action: 'batchUpdateEvents',
            updates: JSON.stringify([{ date: DAY, eventId: '宿', row: 2, eventData: fields }]),
        });
        const { events } = app.get({ action: 'getData' }).data.days[0];
        expect(events).toHaveLength(2);
        events.forEach((e) => expect(e).toMatchObject(fields));
    });

    it('does not change neighbouring fields on a later update', () => {
        const app = loadBackend({ events: [eventRow(DAY, '宿', { bookingRef: '0042' })] });
        app.post({
            action: 'batchUpdateEvents',
            updates: JSON.stringify([{ date: DAY, eventId: '宿', row: 2, eventData: { status: 'confirmed' } }]),
        });
        expect(app.column('bookingRef')).toEqual(['0042']);
    });

    it.each(TRICKY)('packing names: %s', (name) => {
        const app = loadBackend({ packing: [['p1', name, 'other', false, '', false, '']] });
        const { data } = app.get({ action: 'updatePackingItem', id: '', name, category: 'other' });
        expect(data.name).toBe(name);
        app.post({
            action: 'batchUpdatePackingItems',
            items: JSON.stringify([{ ...data, isChecked: 'true' }, { id: 'p2', name, category: 'other', isChecked: 'false' }]),
        });
        expect(app.get({ action: 'getPackingList' }).data.map((i) => [i.name, i.isChecked])).toEqual([[name, false], [name, true], [name, false]]);
    });

    it.each(TRICKY)('trip titles: %s', (title) => {
        const app = loadBackend();
        const { data } = app.post({ action: 'saveTrip', trip: JSON.stringify({ title, startDate: DAY, budget: 5000 }) });
        expect(app.get({ action: 'getData' }).data.trips).toEqual([{ id: data.id, title, startDate: DAY, theme: 'auto', budget: 5000 }]);
    });

    it('fixTimeData turns date cells into text and keeps the year of the others', () => {
        const app = loadBackend({
            events: [eventRow(DAY, '海', { time: '9:05' }), eventRow(new Date(2026, 7, 11), '山', { time: new Date(1899, 11, 30, 7, 5) })],
        });
        app.get({ action: 'fixTimeData' });
        expect(app.column('date')).toEqual([DAY, '8/11']);
        expect(app.column('time')).toEqual(['9:05', '07:05']);
    });
});
