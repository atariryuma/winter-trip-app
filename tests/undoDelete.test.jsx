// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '../frontend/src/lib/api';
import TripProvider from '../frontend/src/store/TripProvider';
import { useTrip } from '../frontend/src/store/context';
import { ToastContext } from '../frontend/src/ui/contexts';

const DATE = '2027/8/10';
let sheet; // names by row, as on the server
let toasts;
let trip;

const Probe = () => { trip = useTrip(); return null; };
const names = () => trip.days.flatMap((d) => d.events.map((e) => e.name));
const idOf = (name) => trip.days.flatMap((d) => d.events).find((e) => e.name === name).id;
const wait = (ms) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(async () => {
    vi.useFakeTimers();
    localStorage.clear();
    sheet = ['朝食', '海', '昼食', '夕食'];
    toasts = [];
    vi.spyOn(api, 'getData').mockImplementation(async () => ({
        apiVersion: 2,
        trips: [{ id: 'default', title: '沖縄', startDate: DATE, theme: 'auto', budget: 0 }],
        days: [{ id: 'd', date: DATE, events: sheet.map((name, i) => ({ id: `ev-${i + 2}`, name, time: `1${i}:00`, category: 'meal' })) }],
    }));
    vi.spyOn(api, 'deleteEvent').mockImplementation(async ({ name }) => { sheet = sheet.filter((n) => n !== name); });
    const showToast = (_type, _message, options) => toasts.push(options);
    render(<ToastContext.Provider value={{ showToast }}><TripProvider><Probe /></TripProvider></ToastContext.Provider>);
    await wait(0);
});

afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
});

const deleteTwo = async () => {
    act(() => trip.deleteEvent(idOf('朝食')));
    await wait(3000);
    act(() => trip.deleteEvent(idOf('昼食')));
    await wait(3500); // the first is gone from the sheet and a refresh is due; the second can still be undone
};

describe('deleting two events in a row', () => {
    it('keeps showing the right events while the second can be undone', async () => {
        await deleteTwo();
        expect(sheet).toEqual(['海', '昼食', '夕食']);
        expect(names()).toEqual(['海', '夕食']);
        await wait(5000);
        expect(names()).toEqual(['海', '夕食']);
        expect(sheet).toEqual(['海', '夕食']);
    });

    it('brings the second back once when undone, with its new row', async () => {
        await deleteTwo();
        act(() => toasts[1].action.onClick());
        expect(names()).toEqual(['海', '昼食', '夕食']);
        await wait(1000);
        expect(names()).toEqual(['海', '昼食', '夕食']);
        expect(idOf('昼食')).toBe('ev-3');
    });
});

it('reloads the rows after deletes sent while going to the background', async () => {
    act(() => trip.deleteEvent(idOf('海')));
    act(() => { window.dispatchEvent(new Event('pagehide')); });
    expect(api.deleteEvent).toHaveBeenCalledWith(expect.objectContaining({ name: '海', row: 3 }), { keepalive: true });
    await wait(1000);
    expect(names()).toEqual(['朝食', '昼食', '夕食']);
    expect(idOf('夕食')).toBe('ev-4');
});
