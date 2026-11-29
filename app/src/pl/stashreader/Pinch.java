package pl.stashreader;

/** Text size of the whole app, from A-/A+ or a two-finger pinch. No Android imports. */
final class Pinch {
    private Pinch() {}

    static final int MIN = 70, MAX = 170, STEP = 10;

    /** A size in percent kept between MIN and MAX. */
    static int clamp(int pct) { return Math.max(MIN, Math.min(MAX, pct)); }

    /**
     * The size during a pinch: the size when the fingers went down times how far they moved apart (scale, 1 = not at all),
     * in steps of 10%, so the text reflows only a few times per pinch.
     */
    static int zoomFor(int start, float scale) {
        if (!(scale > 0) || Float.isInfinite(scale)) return clamp(start);
        return clamp(Math.round(start * scale / STEP) * STEP);
    }
}
