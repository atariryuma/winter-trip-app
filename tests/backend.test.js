import { describe, expect, it } from 'vitest';
import { eventRow, loadBackend } from './fakeGas';

const DAY = '2027/8/10';

describe('backend events', () => {
    it('groups events by day and orders them by time', () => {
        const { data } = loadBackend({
            events: [
                eventRow('2027/8/11', '海', { time: '10:00' }),
                eventRow(DAY, '夕食', { time: '18:00' }),
                eventRow(DAY, '昼食', { time: '12:00', budget: '3000/父' }),
            ],
        }).get({ action: 'getData' });
        expect(data.days.map((d) => [d.date, d.dayOfWeek, d.events.map((e) => e.name)])).toEqual([
            [DAY, '火', ['昼食', '夕食']],
            ['2027/8/11', '水', ['海']],
        ]);
        expect(data.days[0].events[0]).toMatchObject({ id: 'ev-4', budgetAmount: '3000', budgetPaidBy: '父' });
    });

    it('adds an event with its date and time kept as text', () => {
        const app = loadBackend();
        app.post({ action: 'addEvent', eventData: JSON.stringify({ date: DAY, name: '出発', time: '9:05', tripId: 'trip-a' }) });
        expect(app.column('date')).toEqual([DAY]);
        expect(app.column('time')).toEqual(['9:05']);
    });

    it('uses the row hint to tell same-named events apart', () => {
        const app = loadBackend({ events: [eventRow(DAY, '昼食', { memo: '1' }), eventRow(DAY, '昼食', { memo: '2' })] });
        app.get({ action: 'deleteEvent', date: DAY, eventId: '昼食', row: '3' });
        expect(app.column('memo')).toEqual(['1']);
    });

    it('falls back to date and name when the row moved', () => {
        const app = loadBackend({ events: [eventRow(DAY, '朝食'), eventRow(DAY, '昼食')] });
        app.get({ action: 'deleteEvent', date: DAY, eventId: '昼食', row: '9' });
        expect(app.names()).toEqual(['朝食']);
    });

    it('updates only the fields that were sent', () => {
        const app = loadBackend({ events: [eventRow(DAY, '宿', { memo: '駅前', budget: '9000/母' })] });
        app.post({
            action: 'batchUpdateEvents',
            updates: JSON.stringify([{ date: DAY, eventId: '宿', row: 2, eventData: { status: 'confirmed' } }]),
        });
        expect(app.column('status')).toEqual(['confirmed']);
        expect(app.column('memo')).toEqual(['駅前']);
        expect(app.column('budget')).toEqual(['9000/母']);
    });

    it('moves an event to another day', () => {
        const app = loadBackend({ events: [eventRow(DAY, '海')] });
        app.get({
            action: 'moveEvent',
            eventData: JSON.stringify({ originalDate: DAY, eventId: '海', row: 2, newDate: '2027/8/12', newStartTime: '13:00' }),
        });
        expect(app.column('date')).toEqual(['2027/8/12']);
        expect(app.column('time')).toEqual(['13:00']);
    });

    it('rejects unknown actions', () => {
        expect(loadBackend().post({ action: 'nope' }).status).toBe('error');
    });
});

describe('backend trips', () => {
    const rows = () => [eventRow(DAY, 'A1'), eventRow(DAY, 'B1', { tripId: 'trip-b' }), eventRow('2027/8/11', 'A2'), eventRow('8/12', '古い', { tripId: '' })];

    it('deletes one trip and leaves the others', () => {
        const app = loadBackend({
            events: rows(),
            trips: [['trip-a', '沖縄', DAY, 'auto', 0, ''], ['trip-b', '北海道', DAY, 'auto', 0, '']],
        });
        app.post({ action: 'deleteTrip', id: 'trip-a' });
        expect(app.names()).toEqual(['B1', '古い']);
        expect(app.get({ action: 'getData' }).data.trips.map((t) => t.id)).toEqual(['trip-b']);
    });

    it('shifts one trip by swapping dates safely', () => {
        const app = loadBackend({ events: rows() });
        app.post({
            action: 'renameDates',
            tripId: 'trip-a',
            changes: JSON.stringify([{ from: DAY, to: '2027/8/11' }, { from: '2027/8/11', to: '2027/8/12' }]),
        });
        expect(app.column('date')).toEqual(['2027/8/11', DAY, '2027/8/12', '8/12']);
    });

    it('replaces only the imported trip', () => {
        const app = loadBackend({ events: rows() });
        const csv = 'date,type,category,name\n2027/8/20,activity,activity,"新しい, 予定"\n';
        expect(app.post({ action: 'uploadEvents', tripId: 'trip-a', data: csv }).data.uploaded).toBe(1);
        expect(app.names()).toEqual(['B1', '古い', '新しい, 予定']);
    });
});

describe('backend packing list', () => {
    it('adds, updates and deletes items', () => {
        const app = loadBackend({ packing: [] });
        const { data: saved } = app.get({ action: 'updatePackingItem', id: '', name: '充電器', category: 'electronics', isChecked: 'false' });
        app.post({
            action: 'batchUpdatePackingItems',
            items: JSON.stringify([{ ...saved, isChecked: 'true' }, { id: 'x1', name: '水着', category: 'clothing', isChecked: 'false' }]),
        });
        const list = () => app.get({ action: 'getPackingList' }).data.map((i) => [i.name, i.isChecked]);
        expect(list()).toEqual([['充電器', true], ['水着', false]]);
        app.get({ action: 'deletePackingItem', id: saved.id });
        expect(list()).toEqual([['水着', false]]);
    });
});
