package pl.stashreader;

/** Where the next step of a learning path goes inside the Feed. The places of cards and of what comes back are in app/assets/learn.js. No Android imports. */
final class FeedMix {
    private FeedMix() {}

    /** The next step of a learning path goes after this many articles. */
    static final int PATH_AT = 6;

    /** How many articles come before the learning path card: PATH_AT, or all of them in a shorter list. */
    static int pathSlot(int articles) { return Math.max(0, Math.min(articles, PATH_AT)); }
}
