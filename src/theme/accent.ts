/**
 * The app's orange action colour. Light mode keeps iOS system orange; in dark mode it's toned down
 * a little (deeper, less saturated) so buttons and highlights don't glow against the black background.
 */
export const ACCENT_LIGHT = "#FF9500";
export const ACCENT_DARK = "#E0861C";

export function accentColor(isDark: boolean) {
    return isDark ? ACCENT_DARK : ACCENT_LIGHT;
}

/** The accent at a given opacity (0–1), for soft fills like selected chips. */
export function accentAlpha(isDark: boolean, alpha: number) {
    const [r, g, b] = isDark ? [224, 134, 28] : [255, 149, 0];
    return `rgba(${r},${g},${b},${alpha})`;
}
