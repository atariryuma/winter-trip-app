import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const CODE = readFileSync(new URL('../backend/Code.js', import.meta.url), 'utf8');

/**
 * What Google Sheets stores for a value written with setValue(s)/appendRow.
 * Strings are parsed as if typed into the cell, unless they start with an apostrophe.
 */
export const asTyped = (value) => {
    if (typeof value !== 'string') return value === undefined || value === null ? '' : value;
    if (value.startsWith("'")) return value.slice(1);
    if (/^[=+]\D/.test(value)) return '#ERROR!';
    if (/^[=+-]?\d+(\.\d+)?([+-]\d+)*$/.test(value)) {
        return value.replace(/^[=+]/, '').split(/(?=[+-])/).reduce((sum, n) => sum + Number(n), 0);
    }
    if (/^(true|false)$/i.test(value)) return value.toLowerCase() === 'true';
    const time = /^(\d{1,2}):(\d{2})$/.exec(value);
    if (time) return new Date(1899, 11, 30, Number(time[1]), Number(time[2]));
    const date = /^(?:(\d{4})[/-])?(\d{1,2})[/-](\d{1,2})$/.exec(value);
    if (date && Number(date[2]) <= 12) {
        return new Date(Number(date[1] || new Date().getFullYear()), Number(date[2]) - 1, Number(date[3]));
    }
    return value;
};

class FakeSheet {
    constructor(rows = []) {
        this.rows = rows.map((r) => [...r]);
    }

    getLastRow() {
        let last = this.rows.length;
        while (last > 0 && this.rows[last - 1].every((c) => c === '' || c === undefined)) last -= 1;
        return last;
    }

    getMaxRows() { return 1000; }

    getRange(row, col, numRows = 1, numCols = 1) {
        if (row < 1 || numRows < 1) throw new Error(`Bad range: row ${row}, ${numRows} rows`);
        const read = () => Array.from({ length: numRows }, (_, r) =>
            Array.from({ length: numCols }, (_, c) => this.rows[row - 1 + r]?.[col - 1 + c] ?? ''));
        const write = (values) => values.forEach((line, r) => line.forEach((v, c) => {
            while (this.rows.length < row + r) this.rows.push([]);
            this.rows[row - 1 + r][col - 1 + c] = asTyped(v);
        }));
        return {
            getValues: read,
            getValue: () => read()[0][0],
            setValues: (values) => {
                if (values.length !== numRows || values.some((l) => l.length !== numCols)) throw new Error('Size mismatch');
                write(values);
            },
            setValue: (v) => write([[v]]),
            clearContent: () => write(Array.from({ length: numRows }, () => Array(numCols).fill(''))),
        };
    }

    getDataRange() { return this.getRange(1, 1, Math.max(1, this.getLastRow()), Math.max(1, ...this.rows.map((r) => r.length))); }

    appendRow(values) {
        this.rows.length = this.getLastRow();
        this.rows.push(values.map(asTyped));
    }

    deleteRow(row) { this.deleteRows(row, 1); }

    deleteRows(row, count) { this.rows.splice(row - 1, count); }

    setFrozenRows() {}

    hideSheet() {}
}

const pad = (n) => String(n).padStart(2, '0');

const formatDate = (d, _zone, pattern) => pattern
    .replace('yyyy', d.getFullYear())
    .replace('MM', pad(d.getMonth() + 1))
    .replace('dd', pad(d.getDate()))
    .replace('HH', pad(d.getHours()))
    .replace('mm', pad(d.getMinutes()))
    .replace('M', d.getMonth() + 1)
    .replace(/d(?!\d)/, d.getDate());

export const EVENTS_HEADER = [
    'date', 'type', 'category', 'name', 'time', 'endTime', 'from', 'to', 'status', 'bookingRef', 'memo', 'budget', 'tripId',
];

/** A row of the events sheet as it is stored (already text). */
export const eventRow = (date, name, extra = {}) => {
    const values = { date, type: 'activity', category: 'sightseeing', name, status: 'planned', tripId: 'trip-a', ...extra };
    return EVENTS_HEADER.map((key) => values[key] ?? '');
};

/** Load backend/Code.js with in-memory Google services. */
export const loadBackend = ({ events = [], trips = [], packing = null, onFlush = () => {}, globals = {} } = {}) => {
    const sheets = { events: new FakeSheet([EVENTS_HEADER, ...events]) };
    if (trips.length > 0) {
        sheets.trips = new FakeSheet([['id', 'title', 'startDate', 'theme', 'budget', 'createdAt'], ...trips]);
    }
    if (packing) {
        sheets.packing_list = new FakeSheet([['id', 'name', 'category', 'isShared', 'assignee', 'isChecked', 'createdAt'], ...packing]);
    }
    const spreadsheet = {
        getSheetByName: (name) => sheets[name] || null,
        insertSheet: (name) => { sheets[name] = new FakeSheet(); return sheets[name]; },
    };
    const properties = new Map();
    const cache = new Map();
    const lock = { held: false, busy: false, uses: 0 };
    let uuid = 0;

    const context = vm.createContext({
        Date,
        console,
        SpreadsheetApp: { getActiveSpreadsheet: () => spreadsheet, openById: () => spreadsheet, flush: () => onFlush() },
        PropertiesService: {
            getScriptProperties: () => ({
                getProperty: (k) => properties.get(k) ?? null,
                setProperty: (k, v) => { properties.set(k, String(v)); },
            }),
        },
        CacheService: {
            getScriptCache: () => ({
                get: (k) => cache.get(k) ?? null,
                put: (k, v) => { cache.set(k, v); },
                remove: (k) => { cache.delete(k); },
            }),
        },
        LockService: {
            getScriptLock: () => ({
                tryLock: () => {
                    if (lock.held || lock.busy) return false;
                    lock.held = true;
                    lock.uses += 1;
                    return true;
                },
                releaseLock: () => { lock.held = false; },
            }),
        },
        ContentService: {
            MimeType: { JSON: 'json' },
            createTextOutput: (text) => ({ text, setMimeType() { return this; } }),
        },
        Utilities: {
            formatDate,
            getUuid: () => `uuid-${++uuid}-0000`,
            base64Encode: (bytes) => Buffer.from(bytes).toString('base64'),
            newBlob: (text) => ({ getBytes: () => Buffer.from(text) }),
        },
        Logger: { log: () => {} },
        // Drawing the overview map is best effort: the API carries on without it.
        Maps: { newStaticMap: () => { throw new Error('no maps in tests'); } },
        ...globals,
    });
    vm.runInContext(CODE, context);

    const call = (method) => (params) => JSON.parse(context[method]({ parameter: params }).text);
    return {
        sheets,
        cache,
        lock,
        get: call('doGet'),
        post: call('doPost'),
        /** Names in the events sheet, top to bottom. */
        names: () => sheets.events.rows.slice(1).filter((r) => r.some((c) => c !== '')).map((r) => r[3]),
        column: (key) => sheets.events.rows.slice(1).map((r) => r[EVENTS_HEADER.indexOf(key)]),
    };
};
