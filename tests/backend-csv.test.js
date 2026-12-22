import { describe, expect, it } from 'vitest';
import { eventRow, loadBackend } from './fakeGas';

const DAY = '2027/8/10';
const HEADER = 'date,type,category,name\n';
const app = () => loadBackend({ events: [eventRow(DAY, 'A1'), eventRow(DAY, 'B1', { tripId: 'trip-b' }), eventRow(DAY, 'A2')] });
const upload = (backend, data, tripId = 'trip-a') => backend.post({ action: 'uploadEvents', data, ...(tripId ? { tripId } : {}) });

describe('CSV import', () => {
    it.each(['trip-a', ''])('keeps the events when no row has a date (trip "%s")', (tripId) => {
        const backend = app();
        const res = upload(backend, `${HEADER},activity,activity,海\n  ,activity,activity,山\n`, tripId);
        expect(res.status).toBe('error');
        expect(backend.names()).toEqual(['A1', 'B1', 'A2']);
    });

    it('keeps the old events when writing the new ones fails', () => {
        const backend = app();
        const sheet = backend.sheets.events;
        const getRange = sheet.getRange.bind(sheet);
        sheet.getRange = (...args) => ({ ...getRange(...args), setValues: () => { throw new Error('Service error'); } });
        expect(upload(backend, `${HEADER}${DAY},activity,activity,海\n`).status).toBe('error');
        expect(backend.names()).toEqual(['A1', 'B1', 'A2']);
    });

    it('replaces one trip', () => {
        const backend = app();
        expect(upload(backend, `${HEADER}${DAY},activity,activity,海\n${DAY},activity,activity,山\n`).data.uploaded).toBe(2);
        expect(backend.names()).toEqual(['B1', '海', '山']);
        expect(backend.column('tripId')).toEqual(['trip-b', 'trip-a', 'trip-a']);
    });

    it('replaces everything without a trip id', () => {
        const backend = app();
        upload(backend, `${HEADER}${DAY},activity,activity,海\n`, '');
        expect(backend.names()).toEqual(['海']);
    });

    it('adds rows when the sheet is full', () => {
        const backend = app();
        const sheet = backend.sheets.events;
        const added = [];
        sheet.getMaxRows = () => 4;
        sheet.insertRowsAfter = (row, count) => added.push([row, count]);
        upload(backend, `${HEADER}${DAY},activity,activity,海\n${DAY},activity,activity,山\n`);
        expect(added).toEqual([[4, 2]]);
    });
});
