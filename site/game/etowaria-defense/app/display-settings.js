const KEY = 'etowaria-defense.display.v1';
export const QUALITY = Object.freeze({
    balanced: { native: 36, fallback: 24, copies: 4, pixels: 1.5, numbers: 22 },
    high: { native: 48, fallback: 24, copies: 8, pixels: 2, numbers: 28 },
    low: { native: 16, fallback: 24, copies: 2, pixels: 1, numbers: 12 }
});
export function readDisplaySettings(storage = globalThis.localStorage) {
    try {
        const value = JSON.parse(storage?.getItem(KEY) || '{}');
        return { quality: Object.hasOwn(QUALITY, value.quality) ? value.quality : 'balanced',
            size: ['compact', 'standard', 'large'].includes(value.size) ? value.size : 'standard' };
    } catch { return { quality: 'balanced', size: 'standard' }; }
}
export function applyDisplaySettings(value) {
    try { localStorage.setItem(KEY, JSON.stringify(value)); } catch { /* Session settings still apply. */ }
    document.documentElement.style.setProperty('--ui-scale', String({ compact: .9, standard: 1, large: 1.16 }[value.size] || 1));
    window.dispatchEvent(new CustomEvent('defense-display-change', { detail: value }));
}
