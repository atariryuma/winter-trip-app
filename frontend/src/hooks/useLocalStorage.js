import { useCallback, useEffect, useState } from 'react';

const read = (key, fallback) => {
    try {
        const raw = localStorage.getItem(key);
        return raw === null ? fallback : JSON.parse(raw);
    } catch {
        return fallback;
    }
};

/** useState persisted to localStorage (JSON) and synced across tabs and hook instances. */
export function useLocalStorage(key, fallback) {
    const [stored, setStored] = useState(() => ({ key, value: read(key, fallback) }));

    // The key can change while mounted (each trip has its own shopping list). Without
    // this the old key's value would stay on screen and be saved under the new key.
    let current = stored;
    if (stored.key !== key) {
        current = { key, value: read(key, fallback) };
        setStored(current);
    }

    useEffect(() => {
        const sync = (e) => {
            if (!e.key || e.key === key) setStored({ key, value: read(key, fallback) });
        };
        window.addEventListener('storage', sync);
        window.addEventListener('local-storage', sync);
        return () => {
            window.removeEventListener('storage', sync);
            window.removeEventListener('local-storage', sync);
        };
        // fallback is a default for first read only
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [key]);

    const update = useCallback((next) => {
        setStored((prev) => {
            const resolved = typeof next === 'function' ? next(prev.value) : next;
            try {
                localStorage.setItem(key, JSON.stringify(resolved));
            } catch {
                /* ignore quota errors */
            }
            queueMicrotask(() => window.dispatchEvent(new StorageEvent('local-storage', { key })));
            return { key, value: resolved };
        });
    }, [key]);

    return [current.value, update];
}
