// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useLocalStorage } from '../frontend/src/hooks/useLocalStorage';

const EMPTY = [];
const setup = (key) => renderHook(({ k }) => useLocalStorage(k, EMPTY), { initialProps: { k: key } });
const saved = (key) => JSON.parse(localStorage.getItem(key));

beforeEach(() => localStorage.clear());
afterEach(cleanup);

describe('useLocalStorage', () => {
    it('shows the other list as soon as the key changes', () => {
        localStorage.setItem('a', '["泡盛"]');
        localStorage.setItem('b', '["白い恋人"]');
        const { result, rerender } = setup('a');
        rerender({ k: 'b' });
        expect(result.current[0]).toEqual(['白い恋人']);
        rerender({ k: 'c' });
        expect(result.current[0]).toEqual([]);
    });

    it('adds to the list on screen and leaves the previous one alone', () => {
        localStorage.setItem('a', '["泡盛"]');
        localStorage.setItem('b', '["白い恋人"]');
        const { result, rerender } = setup('a');
        rerender({ k: 'b' });
        act(() => result.current[1]((prev) => [...prev, '昆布']));
        expect(saved('b')).toEqual(['白い恋人', '昆布']);
        expect(saved('a')).toEqual(['泡盛']);
    });

    it('keeps several uses of one key in step', async () => {
        const one = setup('a');
        const two = setup('a');
        await act(async () => one.result.current[1](['泡盛']));
        expect(two.result.current[0]).toEqual(['泡盛']);
    });
});
