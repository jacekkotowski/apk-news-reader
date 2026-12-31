package pl.stashreader;

import android.content.Context;

/** Adds a source from any address; {@link SourceFinder} finds its feed. */
final class Discoverer {
    private Discoverer() {}
    /** Stands before a message about a source that was added. */
    static final String ADDED = "+";

    /** Returns "" when a source was added, "+" and a note when it was added but does not answer yet, otherwise why it was not. */
    static String add(Context c, String input) {
        Refresher.loadKeys(c);
        SourceFinder.Found f = SourceFinder.find(input, new SourceFinder.Web() {
            @Override public byte[] get(String url) throws java.io.IOException { return Refresher.fetch(url); }
        }, Refresher.hasYouTubeKey());
        if (f.feed.isEmpty()) return f.error;
        Db db = Db.get(c);
        long id = db.addSource(f.feed, "", "");
        if (id == -1) return "That source is already in the list";
        Refresher.single(c, id);
        if (!f.feed.startsWith(YouTube.FEED) || db.sourceError(id).isEmpty()) return "";
        return ADDED + "Added. YouTube's feed is not answering now; its videos will come with a later refresh.";
    }
}
