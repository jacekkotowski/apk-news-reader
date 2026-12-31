package pl.stashreader;

import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONObject;

/** Sources, topics and cached items. Items: state 0 new, 1 kept, 2 done, 3 "less like this". */
final class Db extends SQLiteOpenHelper {
    static final int NEW = 0, KEPT = 1, DONE = 2, LESS = 3;
    static final int MAX_ITEMS = 2000, FEED_LIMIT = 300, RANK_POOL = 1500;
    /** Starter searches: {kind, query, topic}. They bring items from places nobody added by hand. */
    private static final String[][] DEFAULT_QUERIES = {
        {QuerySource.ARXIV, "causal inference", "causal inference"}, {QuerySource.HF, "", "AI for data science"},
        {QuerySource.RECS, "", "AI for data science"},
        {QuerySource.REDDIT, "r/datascience", "data science"},
        {QuerySource.S2, "causal machine learning", "causal inference"}};
    /** The repository was called apk-news-reader until 1.30; a phone from before has the curator under the old address. */
    static final String CURATOR_URL = "https://raw.githubusercontent.com/jacekkotowski/apk-stash-reader/curator-data/curator.xml", CURATOR_OLD = "https://raw.githubusercontent.com/jacekkotowski/apk-news-reader/curator-data/curator.xml";
    private static final String[][] DEFAULT_TOPICS = {{"tidymodels", "3"}, {"Power BI", "3"}, {"DAX", "2"}, {"Claude Code", "3"}, {"machine learning", "2"}, {"LLM", "2"}, {"data science", "2"}, {"causal inference", "2"}, {"duckdb", "2"}};
    private static final String WHEN = "CASE WHEN i.pub>0 THEN i.pub ELSE i.fetched END";
    /** Learning path sources: their items are not Feed items. */
    static final String PATHS = "(SELECT id FROM sources WHERE kind='path')", ACTIVE_PATHS = "(SELECT id FROM sources WHERE kind='path' AND enabled=1)";
    private static Db instance;
    private final Context ctx;

    static synchronized Db get(Context c) {
        if (instance == null) instance = new Db(c.getApplicationContext());
        return instance;
    }
    private Db(Context c) { super(c, "stash.db", null, 24); ctx = c; }
    /** Settings: the subject whose cards are studied, and the words of texts about it, one a line. */
    static final String STUDY = "study", STUDY_WORDS = "studyWords";

    @Override public void onConfigure(SQLiteDatabase d) { d.setForeignKeyConstraintsEnabled(true); }
    @Override public void onCreate(SQLiteDatabase d) {
        d.execSQL("CREATE TABLE sources(id INTEGER PRIMARY KEY, url TEXT UNIQUE NOT NULL, name TEXT NOT NULL DEFAULT '', topic TEXT NOT NULL DEFAULT '', custom INTEGER NOT NULL DEFAULT 0, enabled INTEGER NOT NULL DEFAULT 1, last_ok INTEGER NOT NULL DEFAULT 0, last_error TEXT NOT NULL DEFAULT '', retry_after INTEGER NOT NULL DEFAULT 0, kind TEXT NOT NULL DEFAULT 'rss', query TEXT NOT NULL DEFAULT '', surprise_less INTEGER NOT NULL DEFAULT 0, removed INTEGER NOT NULL DEFAULT 0)");
        d.execSQL("CREATE TABLE items(id INTEGER PRIMARY KEY, source_id INTEGER NOT NULL REFERENCES sources(id) ON DELETE CASCADE, key TEXT UNIQUE NOT NULL, title TEXT NOT NULL, excerpt TEXT NOT NULL, html TEXT NOT NULL, full INTEGER NOT NULL DEFAULT 0, link TEXT NOT NULL, pub INTEGER NOT NULL, fetched INTEGER NOT NULL, mins INTEGER NOT NULL DEFAULT 1, state INTEGER NOT NULL DEFAULT 0, article TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '', kept_at INTEGER NOT NULL DEFAULT 0, because TEXT NOT NULL DEFAULT '', audio TEXT NOT NULL DEFAULT '', ai TEXT NOT NULL DEFAULT '', seen INTEGER NOT NULL DEFAULT 0, opened_at INTEGER NOT NULL DEFAULT 0, author TEXT NOT NULL DEFAULT '', ai_wanted INTEGER NOT NULL DEFAULT 0, star INTEGER NOT NULL DEFAULT 0)");
        d.execSQL("CREATE INDEX items_state ON items(state)");
        createTopics(d);
        createHighlights(d);
        createCards(d);
        cardsV20(d);
        createPaths(d);
        pathsV18(d);
        createPathLog(d);
        createIndex(d);
        createListen(d);
        createWeeks(d);
        createVectors(d);
        try {
            JSONArray a = new JSONObject(readAsset("starter.json")).getJSONArray("feeds");
            for (int k = 0; k < a.length(); k++) {
                JSONObject o = a.getJSONObject(k);
                ContentValues v = new ContentValues();
                v.put("url", o.getString("url")); v.put("name", o.getString("name")); v.put("topic", o.optString("topic", ""));
                d.insertWithOnConflict("sources", null, v, SQLiteDatabase.CONFLICT_IGNORE);
            }
        } catch (Exception e) { /* an empty list is better than a crash; the Sources screen can add feeds */ }
        seedQueries(d);
    }

    /** The starter sources that came in with one version of the database, for a phone that has the older ones; those you removed stay away. */
    private void addStarter(SQLiteDatabase d, int since) {
        try {
            JSONArray a = new JSONObject(readAsset("starter.json")).getJSONArray("feeds");
            for (int k = 0; k < a.length(); k++) {
                JSONObject x = a.getJSONObject(k);
                if (x.optInt("since") != since) continue;
                ContentValues v = new ContentValues();
                v.put("url", x.getString("url")); v.put("name", x.getString("name")); v.put("topic", x.optString("topic", ""));
                d.insertWithOnConflict("sources", null, v, SQLiteDatabase.CONFLICT_IGNORE);
            }
        } catch (Exception e) { /* the Sources screen can still add them */ }
    }

    private void seedQueries(SQLiteDatabase d) {
        for (String[] q : DEFAULT_QUERIES) {
            ContentValues v = new ContentValues();
            v.put("url", QuerySource.key(q[0], q[1])); v.put("kind", q[0]); v.put("query", q[1]); v.put("topic", q[2]);
            d.insertWithOnConflict("sources", null, v, SQLiteDatabase.CONFLICT_IGNORE);
        }
    }
    @Override public void onUpgrade(SQLiteDatabase d, int o, int n) {
        // first, so that every step below finds the curator under its new address (1.30); the row stays, paused or removed as it was
        if (o < 24) d.execSQL("UPDATE OR IGNORE sources SET url='" + CURATOR_URL + "' WHERE url='" + CURATOR_OLD + "'");
        if (o < 2) d.execSQL("ALTER TABLE items ADD COLUMN article TEXT NOT NULL DEFAULT ''");
        if (o < 3) createTopics(d);
        if (o < 4) {
            d.execSQL("ALTER TABLE items ADD COLUMN note TEXT NOT NULL DEFAULT ''");
            d.execSQL("ALTER TABLE items ADD COLUMN kept_at INTEGER NOT NULL DEFAULT 0");
            d.execSQL("UPDATE items SET kept_at=fetched WHERE state=" + KEPT);
            createHighlights(d);
        }
        if (o < 5) {
            d.execSQL("ALTER TABLE sources ADD COLUMN kind TEXT NOT NULL DEFAULT 'rss'");
            d.execSQL("ALTER TABLE sources ADD COLUMN query TEXT NOT NULL DEFAULT ''");
            seedQueries(d);
        }
        if (o < 6) {
            d.execSQL("ALTER TABLE items ADD COLUMN because TEXT NOT NULL DEFAULT ''");
            ContentValues v = new ContentValues();
            v.put("url", QuerySource.key(QuerySource.RECS, "")); v.put("kind", QuerySource.RECS); v.put("query", ""); v.put("topic", "AI for data science");
            d.insertWithOnConflict("sources", null, v, SQLiteDatabase.CONFLICT_IGNORE);
        }
        if (o < 7) { // the daily curator feed, published by the curator workflow
            ContentValues v = new ContentValues();
            v.put("url", CURATOR_URL); v.put("name", "Curator (daily, from the cloud)");
            d.insertWithOnConflict("sources", null, v, SQLiteDatabase.CONFLICT_IGNORE);
        }
        if (o < 8) { // podcast audio, and the new starter channels and podcasts
            d.execSQL("ALTER TABLE items ADD COLUMN audio TEXT NOT NULL DEFAULT ''");
            try {
                JSONArray a = new JSONObject(readAsset("starter.json")).getJSONArray("feeds");
                for (int k = 0; k < a.length(); k++) {
                    JSONObject x = a.getJSONObject(k);
                    ContentValues v = new ContentValues();
                    v.put("url", x.getString("url")); v.put("name", x.getString("name")); v.put("topic", x.optString("topic", ""));
                    d.insertWithOnConflict("sources", null, v, SQLiteDatabase.CONFLICT_IGNORE);
                }
            } catch (Exception e) { /* the Sources screen can still add them */ }
        }
        if (o < 9) { // recall cards, one for every highlight you already have
            createCards(d);
            d.execSQL("INSERT INTO cards(item_id, hl_id, due) SELECT item_id, id, created + " + Recall.DAY + " FROM highlights");
        }
        if (o < 10) { // AI notes on items, and learning paths per topic
            d.execSQL("ALTER TABLE items ADD COLUMN ai TEXT NOT NULL DEFAULT ''");
            createPaths(d);
        }
        if (o < 11) d.execSQL("ALTER TABLE sources ADD COLUMN surprise_less INTEGER NOT NULL DEFAULT 0");
        if (o < 13) createListen(d);
        if (o < 14) createWeeks(d);
        if (o >= 14 && o < 16) { // your own line for the week, and whether the Monday card was answered or skipped
            d.execSQL("ALTER TABLE weeks ADD COLUMN answer TEXT NOT NULL DEFAULT ''");
            d.execSQL("ALTER TABLE weeks ADD COLUMN asked INTEGER NOT NULL DEFAULT 0");
        }
        if (o < 15) { // quiet signals: when a card was first looked at in the Feed, and when its article was read for half a minute
            d.execSQL("ALTER TABLE items ADD COLUMN seen INTEGER NOT NULL DEFAULT 0");
            d.execSQL("ALTER TABLE items ADD COLUMN opened_at INTEGER NOT NULL DEFAULT 0");
        }
        if (o < 17) d.execSQL("ALTER TABLE items ADD COLUMN author TEXT NOT NULL DEFAULT ''"); // items already stored get it at the next refresh, if the feed still lists them
        if (o < 18) { // notes made on their own after a keep, and learning paths whose steps are items of their own source
            d.execSQL("ALTER TABLE items ADD COLUMN ai_wanted INTEGER NOT NULL DEFAULT 0");
            pathsV18(d);
        }
        if (o < 19) createPathLog(d);
        if (o < 20) cardsV20(d); // the kind of a question, and cards you dropped as not useful (kept, so they never come back) // what you did with the steps of earlier learning paths, kept when a path is made again
        if (o < 21) createVectors(d); // search by meaning: vectors of kept passages and of items
        if (o < 22) { // the learning cards moved in. News is switched off, not deleted (Sources can switch each on again); sources that explain how to do things come in
            d.execSQL("UPDATE sources SET enabled=0 WHERE kind IN ('" + QuerySource.HN + "','" + QuerySource.GITHUB + "') OR url LIKE 'https://hnrss.org/%' OR url LIKE 'https://github.com/%/releases.atom'");
            d.execSQL("UPDATE items SET state=" + DONE + " WHERE state=" + NEW + " AND source_id IN (SELECT id FROM sources WHERE url='" + CURATOR_URL + "') AND (link LIKE 'https://github.com/%' OR excerpt LIKE '% on Hacker News.%' OR excerpt LIKE '%(Hacker News)%')");
            addStarter(d, 22);
        }
        if (o < 23) { // a source you removed stays as a hidden row, so nothing brings it back; a star on what you kept
            d.execSQL("ALTER TABLE sources ADD COLUMN removed INTEGER NOT NULL DEFAULT 0");
            d.execSQL("ALTER TABLE items ADD COLUMN star INTEGER NOT NULL DEFAULT 0");
        }
        if (o < 12) { // full-text search over kept text, highlights and notes; every kept item is indexed on the first search
            createIndex(d);
            try { d.execSQL("INSERT OR IGNORE INTO fts_dirty SELECT id FROM items WHERE state=" + KEPT); } catch (RuntimeException ignored) { }
        }
    }

    /** Passages of kept items for Ask My Stash. docid = item id * 1000 + number, so one item is replaced with one range delete. */
    private void createIndex(SQLiteDatabase d) {
        try {
            d.execSQL("CREATE VIRTUAL TABLE fts USING fts4(kind, text, notindexed=kind, tokenize=unicode61)");
            d.execSQL("CREATE TABLE fts_dirty(item_id INTEGER PRIMARY KEY)");
        } catch (RuntimeException e) { /* this phone's SQLite has no FTS4: the search says so */ }
    }

    /**
     * v21, search by meaning ({@link Meaning}): pvec holds a vector per passage of a kept item (docid as in fts), ivec one per item
     * (kept items, Feed cards, cards swiped left in the last 60 days) with, for a Feed card, how close it is to the nearest kept
     * item (near, near_id) and to the nearest card swiped left (far); vec_done the kept items whose passages have been sent.
     */
    private void createVectors(SQLiteDatabase d) {
        d.execSQL("CREATE TABLE IF NOT EXISTS pvec(docid INTEGER PRIMARY KEY, item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE, v BLOB NOT NULL)");
        d.execSQL("CREATE INDEX IF NOT EXISTS pvec_item ON pvec(item_id)");
        d.execSQL("CREATE TABLE IF NOT EXISTS ivec(item_id INTEGER PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE, v BLOB NOT NULL, near REAL NOT NULL DEFAULT 0, near_id INTEGER NOT NULL DEFAULT 0, far REAL NOT NULL DEFAULT 0)");
        d.execSQL("CREATE TABLE IF NOT EXISTS vec_done(item_id INTEGER PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE)");
    }

    /** One automatic note per week: start = Monday 00:00 in milliseconds. A row is written once and never changed. */
    private void createWeeks(SQLiteDatabase d) {
        d.execSQL("CREATE TABLE IF NOT EXISTS weeks(start INTEGER PRIMARY KEY, md TEXT NOT NULL, created INTEGER NOT NULL, answer TEXT NOT NULL DEFAULT '', asked INTEGER NOT NULL DEFAULT 0)");
    }

    private void createListen(SQLiteDatabase d) {
        d.execSQL("CREATE TABLE listen(item_id INTEGER PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE, pos INTEGER NOT NULL DEFAULT 0, done INTEGER NOT NULL DEFAULT 0)");
    }

    // ---- Listen to Anything ----

    /** {title, source, text, "1" when the text is the full article} for reading aloud; null when the item is gone or is a video or a podcast. */
    String[] listenInput(long id) {
        try (Cursor c = getReadableDatabase().rawQuery("SELECT i.title, CASE WHEN s.name='' THEN s.url ELSE s.name END, i.article, i.html, i.full, i.link, i.audio FROM items i JOIN sources s ON s.id=i.source_id WHERE i.id=?", new String[]{"" + id})) {
            if (!c.moveToFirst() || !FeedParser.isArticle(c.getString(5), c.getString(6))) return null;
            boolean article = !c.getString(2).isEmpty();
            String text = Sanitizer.text(Listen.dropCode(article ? c.getString(2) : c.getString(3)));
            if (text.isEmpty()) return null;
            return new String[]{c.getString(0), c.getString(1), text, article || c.getInt(4) != 0 ? "1" : "0"};
        }
    }
    int listenPos(long id) {
        try (Cursor c = getReadableDatabase().rawQuery("SELECT pos FROM listen WHERE item_id=?", new String[]{"" + id})) { return c.moveToFirst() ? c.getInt(0) : 0; }
    }
    boolean listenDone(long id) {
        try (Cursor c = getReadableDatabase().rawQuery("SELECT done FROM listen WHERE item_id=?", new String[]{"" + id})) { return c.moveToFirst() && c.getInt(0) != 0; }
    }
    void setListenPos(long id, int pos, boolean done) {
        getWritableDatabase().execSQL("INSERT OR REPLACE INTO listen(item_id, pos, done) VALUES(?,?,?)", new Object[]{id, pos, done ? 1 : 0});
    }
    /** The play queue: kept articles not heard to the end, newest kept first. */
    List<Long> listenQueue() {
        List<Long> out = new ArrayList<>();
        try (Cursor c = getReadableDatabase().rawQuery("SELECT i.id, i.link, i.audio FROM items i LEFT JOIN listen l ON l.item_id=i.id WHERE i.state=" + KEPT + " AND COALESCE(l.done,0)=0 ORDER BY i.kept_at DESC, i.id DESC", null)) {
            while (c.moveToNext()) if (FeedParser.isArticle(c.getString(1), c.getString(2))) out.add(c.getLong(0));
        }
        return out;
    }
    /** The item after this one in the queue order (newest kept first) that has not been heard to the end; the first such item when this one is not in the queue; -1 when none is left. */
    long listenNext(long after) {
        List<long[]> all = new ArrayList<>(); // {id, done}
        try (Cursor c = getReadableDatabase().rawQuery("SELECT i.id, i.link, i.audio, COALESCE(l.done,0) FROM items i LEFT JOIN listen l ON l.item_id=i.id WHERE i.state=" + KEPT + " ORDER BY i.kept_at DESC, i.id DESC", null)) {
            while (c.moveToNext()) if (FeedParser.isArticle(c.getString(1), c.getString(2))) all.add(new long[]{c.getLong(0), c.getLong(3)});
        }
        int at = -1;
        for (int i = 0; i < all.size(); i++) if (all.get(i)[0] == after) at = i;
        for (int i = at + 1; i < all.size(); i++) if (all.get(i)[1] == 0) return all.get(i)[0];
        return -1;
    }

    private void touch(long item) {
        try { getWritableDatabase().execSQL("INSERT OR IGNORE INTO fts_dirty(item_id) VALUES(?)", new Object[]{item}); } catch (RuntimeException ignored) { }
    }

    private static final int PER_ITEM_MAX = 600;

    /** Rebuilds the passages of every item that changed since the last search. */
    private void flushIndex() {
        SQLiteDatabase d = getWritableDatabase();
        List<Long> ids = new ArrayList<>();
        try (Cursor c = d.rawQuery("SELECT item_id FROM fts_dirty LIMIT 500", null)) { while (c.moveToNext()) ids.add(c.getLong(0)); }
        for (long id : ids) {
            d.beginTransaction();
            try {
                d.execSQL("DELETE FROM fts WHERE docid BETWEEN ? AND ?", new Object[]{id * 1000, id * 1000 + 999});
                // the passages change, so their vectors are made again
                d.execSQL("DELETE FROM pvec WHERE item_id=?", new Object[]{id});
                d.execSQL("DELETE FROM vec_done WHERE item_id=?", new Object[]{id});
                List<String[]> ps = new ArrayList<>(); // {kind, text}
                try (Cursor c = d.rawQuery("SELECT state, article, html, note, ai FROM items WHERE id=?", new String[]{"" + id})) {
                    if (c.moveToFirst() && c.getInt(0) == KEPT) {
                        String body = c.getString(1).isEmpty() ? c.getString(2) : c.getString(1);
                        for (String p : Passages.chunk(Sanitizer.text(body))) ps.add(new String[]{"text", p});
                        for (String p : Passages.chunk(c.getString(3))) ps.add(new String[]{"note", p});
                        for (String p : Passages.chunk(c.getString(4).replaceAll("[#*`>]+", " "))) ps.add(new String[]{"ai", p});
                    }
                }
                try (Cursor h = d.rawQuery("SELECT text, note FROM highlights WHERE item_id=? ORDER BY id", new String[]{"" + id})) {
                    while (h.moveToNext()) ps.add(new String[]{"hl", h.getString(0) + (h.getString(1).isEmpty() ? "" : " (my note: " + h.getString(1) + ")")});
                }
                for (int k = 0; k < ps.size() && k < PER_ITEM_MAX; k++) {
                    ContentValues v = new ContentValues();
                    v.put("docid", id * 1000 + k); v.put("kind", ps.get(k)[0]); v.put("text", ps.get(k)[1]);
                    d.insert("fts", null, v);
                }
                d.delete("fts_dirty", "item_id=?", new String[]{"" + id});
                d.setTransactionSuccessful();
            } finally { d.endTransaction(); }
        }
    }

    /** Passages that answer a question, best first, each with its article. Empty when nothing matches. */
    List<Passages.Passage> searchPassages(String question) {
        List<Passages.Passage> cands = new ArrayList<>();
        String match = Passages.matchQuery(question);
        if (match.isEmpty()) return cands;
        try {
            flushIndex();
            try (Cursor c = getReadableDatabase().rawQuery("SELECT docid, kind, text FROM fts WHERE fts MATCH ? LIMIT 400", new String[]{match})) {
                while (c.moveToNext()) { Passages.Passage p = new Passages.Passage(c.getLong(0) / 1000, c.getString(1), c.getString(2)); p.docid = c.getLong(0); cands.add(p); }
            }
        } catch (RuntimeException e) { return new ArrayList<>(); }
        List<Passages.Passage> top = Passages.rank(question, cands, Passages.LIMIT);
        fillTitles(top);
        return top;
    }

    private void fillTitles(List<Passages.Passage> top) {
        for (Passages.Passage p : top) {
            try (Cursor c = getReadableDatabase().rawQuery("SELECT i.title, i.link, CASE WHEN s.name='' THEN s.url ELSE s.name END FROM items i JOIN sources s ON s.id=i.source_id WHERE i.id=?", new String[]{"" + p.itemId})) {
                if (c.moveToFirst()) { p.title = c.getString(0); p.link = c.getString(1); p.source = c.getString(2); }
            }
        }
    }

    /**
     * Ask My Stash with both searches: the keyword passages and the passages close in meaning to the question (its vector qv),
     * the meaning ones after the keyword ones ({@link Meaning#extra}). Without qv, or before any passage has a vector, it is the keyword search alone.
     */
    List<Passages.Passage> searchBoth(String question, byte[] qv) {
        List<Passages.Passage> kw = searchPassages(question);
        if (qv == null) return kw;
        Map<Long, byte[]> vs = new HashMap<>();
        Map<Long, Long> itemOf = new HashMap<>();
        try (Cursor c = getReadableDatabase().rawQuery("SELECT p.docid, p.item_id, p.v FROM pvec p JOIN items i ON i.id=p.item_id WHERE i.state=" + KEPT, null)) {
            while (c.moveToNext()) { vs.put(c.getLong(0), c.getBlob(2)); itemOf.put(c.getLong(0), c.getLong(1)); }
        } catch (RuntimeException e) { return kw; }
        List<Long> kwIds = new ArrayList<>(), mIds = new ArrayList<>();
        Map<Long, Passages.Passage> byId = new HashMap<>();
        for (Passages.Passage p : kw) { kwIds.add(p.docid); byId.put(p.docid, p); itemOf.put(p.docid, p.itemId); }
        for (Meaning.Hit h : Meaning.nearest(qv, vs, Meaning.PASSAGE, 20)) mIds.add(h.id);
        // the keyword passages stay where they are; passages found only by meaning come after them
        List<Passages.Passage> out = new ArrayList<>(kw), fresh = new ArrayList<>();
        for (long d : Meaning.extra(kwIds, mIds, itemOf, Meaning.EXTRA)) {
            Passages.Passage p;
            try (Cursor c = getReadableDatabase().rawQuery("SELECT kind, text FROM fts WHERE docid=?", new String[]{"" + d})) {
                if (!c.moveToFirst()) continue;
                p = new Passages.Passage(itemOf.get(d), c.getString(0), c.getString(1));
            } catch (RuntimeException e) { continue; }
            p.docid = d; p.meaning = true;
            fresh.add(p);
        }
        fillTitles(fresh);
        out.addAll(fresh);
        return out;
    }

    /** True when at least one kept passage has a vector, so a meaning search can add something. */
    boolean hasPassageVectors() { return count("SELECT COUNT(*) FROM (SELECT 1 FROM pvec LIMIT 1)") > 0; }

    String passagesJson(String question) { return passagesJson(searchPassages(question)); }

    String passagesJson(List<Passages.Passage> l) {
        JSONArray a = new JSONArray();
        try {
            for (int i = 0; i < l.size(); i++) {
                Passages.Passage p = l.get(i);
                JSONObject o = new JSONObject();
                o.put("n", i + 1); o.put("id", "" + p.itemId); o.put("kind", p.kind); o.put("text", p.text); o.put("title", p.title); o.put("link", p.link); o.put("source", p.source);
                if (p.meaning) o.put("meaning", true);
                a.put(o);
            }
        } catch (Exception ignored) { }
        return a.toString();
    }

    // ---- Week note ----

    /**
     * On a start: writes the note for last week (Monday to Sunday, phone time zone) if anything was kept in it and no note exists yet.
     * Returns {file name, text} when a note was just written, else null. A week that has a note is never touched again.
     */
    String[] writeWeekNote(long now) {
        try {
            java.util.TimeZone tz = java.util.TimeZone.getDefault();
            SQLiteDatabase d = getWritableDatabase();
            long start = WeekNote.due(now, tz, false);
            try (Cursor c = d.rawQuery("SELECT 1 FROM weeks WHERE start=?", new String[]{"" + start})) {
                if (c.moveToFirst()) return null;
            }
            long end = WeekNote.nextWeek(start, tz);
            List<WeekNote.Item> items = new ArrayList<>();
            List<Ranker.Topic> topics = topicList();
            try (Cursor c = d.rawQuery("SELECT i.id, i.title, i.link, CASE WHEN s.name='' THEN s.url ELSE s.name END, s.topic, i.kept_at, i.note, i.excerpt, i.article FROM items i JOIN sources s ON s.id=i.source_id WHERE i.state=" + KEPT + " AND i.kept_at>=? AND i.kept_at<? ORDER BY i.kept_at, i.id", new String[]{"" + start, "" + end})) {
                while (c.moveToNext()) {
                    WeekNote.Item it = new WeekNote.Item(c.getLong(0), c.getString(1), c.getString(2), c.getString(3), c.getString(4), c.getLong(5), c.getString(6));
                    String art = c.getString(8);
                    it.text = art != null && !art.isEmpty() ? Sanitizer.text(art) : c.getString(7);
                    it.topics.addAll(Ranker.matchedTopics(it.title + " " + c.getString(7), topics));
                    items.add(it);
                }
            }
            if (items.isEmpty()) return null;
            for (WeekNote.Item it : items) {
                try (Cursor h = d.rawQuery("SELECT id, text FROM highlights WHERE item_id=? ORDER BY id", new String[]{"" + it.id})) { while (h.moveToNext()) { it.highlightIds.add(h.getLong(0)); it.highlights.add(h.getString(1)); } }
                MarkdownExport.Note n = noteFor(it.id);
                if (n != null) it.file = MarkdownExport.fileName(n, tz);
            }
            List<long[]> pairs = new ArrayList<>();
            for (int k = 0; k < items.size() && k < 60; k++) {
                for (Related.Hit h : relatedHits(items.get(k).id, 3)) pairs.add(new long[]{items.get(k).id, h.id});
            }
            List<WeekNote.Again> again = new ArrayList<>();
            try (Cursor c = d.rawQuery("SELECT COALESCE(h.text, c.front), i.title FROM cards c JOIN items i ON i.id=c.item_id LEFT JOIN highlights h ON h.id=c.hl_id WHERE c.last>=? AND c.last<? AND c.step=0", new String[]{"" + start, "" + end})) {
                while (c.moveToNext()) again.add(new WeekNote.Again(c.getString(0), c.getString(1)));
            }
            WeekNote.Extra extra = new WeekNote.Extra();
            try (Cursor c = d.rawQuery("SELECT COUNT(*) FROM items WHERE seen>=? AND seen<? AND state<>" + KEPT, new String[]{"" + start, "" + end})) {
                if (c.moveToFirst() && c.getInt(0) > 0) extra.seen = c.getInt(0);
            }
            if (extra.seen > 0) {
                try (Cursor c = d.rawQuery("SELECT CASE WHEN s.name='' THEN s.url ELSE s.name END, COUNT(*) n FROM items i JOIN sources s ON s.id=i.source_id WHERE i.seen>=? AND i.seen<? AND i.state<>" + KEPT
                        + " AND NOT EXISTS (SELECT 1 FROM items k WHERE k.source_id=i.source_id AND k.state=" + KEPT + " AND k.kept_at>=? AND k.kept_at<?) GROUP BY i.source_id HAVING n>=5 ORDER BY n DESC LIMIT 3",
                        new String[]{"" + start, "" + end, "" + start, "" + end})) {
                    while (c.moveToNext()) extra.quiet.add(c.getString(0));
                }
            }
            String md = WeekNote.build(start, tz, items, pairs, again, extra);
            if (md.isEmpty()) return null;
            // the highlights under "To remember" come back as recall cards now
            for (WeekNote.Pick p : WeekNote.toRemember(WeekNote.inWeek(start, tz, items), pairs)) {
                if (p.index < p.item.highlightIds.size()) d.execSQL("UPDATE cards SET due=MIN(due, ?) WHERE hl_id=?", new Object[]{now, p.item.highlightIds.get(p.index)});
            }
            ContentValues v = new ContentValues();
            v.put("start", start); v.put("md", md); v.put("created", now);
            if (d.insertWithOnConflict("weeks", null, v, SQLiteDatabase.CONFLICT_IGNORE) < 0) return null;
            return new String[]{WeekNote.fileName(start, tz), md};
        } catch (RuntimeException e) { return null; }
    }

    /** The Monday question: {start, title} of last week's note while it is unanswered and less than 7 days old, else {}. */
    String weekAskJson(long now) {
        try (Cursor c = getReadableDatabase().rawQuery("SELECT start FROM weeks WHERE asked=0 AND created>? ORDER BY start DESC LIMIT 1", new String[]{"" + (now - 7 * Recall.DAY)})) {
            JSONObject o = new JSONObject();
            if (c.moveToFirst()) { o.put("start", "" + c.getLong(0)); o.put("title", WeekNote.title(c.getLong(0), java.util.TimeZone.getDefault())); }
            return o.toString();
        } catch (Exception e) { return "{}"; }
    }

    /** Your answer to the Monday question goes at the top of the week note; an empty answer just closes the question. Returns {file name, text} to write, or null. */
    String[] weekAnswer(long start, String answer) {
        String a = answer == null ? "" : answer.trim();
        if (a.length() > 2000) a = a.substring(0, 2000);
        SQLiteDatabase d = getWritableDatabase();
        String md = null;
        try (Cursor c = d.rawQuery("SELECT md FROM weeks WHERE start=?", new String[]{"" + start})) { if (c.moveToFirst()) md = c.getString(0); }
        if (md == null) return null;
        ContentValues v = new ContentValues(); v.put("asked", 1);
        if (!a.isEmpty()) { md = WeekNote.withAnswer(md, a); v.put("md", md); v.put("answer", a); }
        d.update("weeks", v, "start=?", new String[]{"" + start});
        return a.isEmpty() ? null : new String[]{WeekNote.fileName(start, java.util.TimeZone.getDefault()), md};
    }

    String weekJson(long start) {
        try (Cursor c = getReadableDatabase().rawQuery("SELECT md FROM weeks WHERE start=?", new String[]{"" + start})) {
            JSONObject o = new JSONObject();
            if (c.moveToFirst()) o.put("md", c.getString(0));
            return o.toString();
        } catch (Exception e) { return "{}"; }
    }

    // ---- Builds on ----

    private static final int REL_CANDIDATES = 25;

    /** Kept items related to this one: [{id, title, link, same when it tells the same thing}], best first, at most limit. Empty when nothing links or FTS4 is missing. */
    String relatedJson(long id, int limit) {
        JSONArray out = new JSONArray();
        try {
            List<Long> words = new ArrayList<>();
            for (Related.Hit h : relatedHits(id, limit)) words.add(h.id);
            for (Meaning.Hit mh : Meaning.mergeRelated(words, meaningHits(id, limit), limit)) {
                long hid = mh.id;
                try (Cursor c = getReadableDatabase().rawQuery("SELECT title, link FROM items WHERE id=? AND state=" + KEPT, new String[]{"" + hid})) {
                    if (!c.moveToFirst()) continue;
                    JSONObject o = new JSONObject();
                    o.put("id", "" + hid); o.put("title", c.getString(0)); o.put("link", c.getString(1));
                    if (Meaning.same(mh.score)) o.put("same", true);
                    out.put(o);
                }
            }
        } catch (Exception e) { return "[]"; }
        return out.toString();
    }

    /** Kept items whose meaning is close to this item's ({@link Meaning#LIKE} or more), best first; empty without vectors. */
    List<Meaning.Hit> meaningHits(long id, int limit) {
        byte[] q = null;
        Map<Long, byte[]> vs = new HashMap<>();
        try (Cursor c = getReadableDatabase().rawQuery("SELECT v.item_id, v.v FROM ivec v JOIN items i ON i.id=v.item_id WHERE i.state=" + KEPT + " OR i.id=?", new String[]{"" + id})) {
            while (c.moveToNext()) { if (c.getLong(0) == id) q = c.getBlob(1); else vs.put(c.getLong(0), c.getBlob(1)); }
        } catch (RuntimeException e) { return new ArrayList<>(); }
        return Meaning.nearest(q, vs, Meaning.LIKE, limit);
    }

    // ---- vectors for MeaningWorker ----

    /** Brings the passages up to date before their vectors are made. */
    void flushIndexNow() { try { flushIndex(); } catch (RuntimeException ignored) { } }

    /** The newest kept item whose passages have no vectors yet, or -1. */
    long nextForPassages() {
        try (Cursor c = getReadableDatabase().rawQuery("SELECT id FROM items WHERE state=" + KEPT + " AND id NOT IN (SELECT item_id FROM vec_done) AND id NOT IN (SELECT item_id FROM fts_dirty) ORDER BY kept_at DESC, id DESC LIMIT 1", null)) {
            return c.moveToFirst() ? c.getLong(0) : -1;
        } catch (RuntimeException e) { return -1; }
    }

    /** {title} then {docid, kind, text} for each passage of an item. */
    List<String[]> passagesOf(long id) {
        List<String[]> out = new ArrayList<>();
        try (Cursor c = getReadableDatabase().rawQuery("SELECT title FROM items WHERE id=?", new String[]{"" + id})) { out.add(new String[]{c.moveToFirst() ? c.getString(0) : ""}); }
        try (Cursor c = getReadableDatabase().rawQuery("SELECT docid, kind, text FROM fts WHERE docid BETWEEN ? AND ? ORDER BY docid", new String[]{"" + id * 1000, "" + (id * 1000 + 999)})) {
            while (c.moveToNext()) out.add(new String[]{"" + c.getLong(0), c.getString(1), c.getString(2)});
        } catch (RuntimeException ignored) { }
        return out;
    }

    /** Saves the passage vectors of one kept item and marks it done (also with no vectors, so it is not tried again). */
    void savePassageVectors(long id, List<Long> docids, List<byte[]> vs) {
        SQLiteDatabase d = getWritableDatabase();
        d.beginTransaction();
        try {
            d.execSQL("DELETE FROM pvec WHERE item_id=?", new Object[]{id});
            for (int k = 0; k < docids.size() && k < vs.size(); k++) d.execSQL("INSERT OR REPLACE INTO pvec(docid, item_id, v) VALUES(?,?,?)", new Object[]{docids.get(k), id, vs.get(k)});
            d.execSQL("INSERT OR IGNORE INTO vec_done(item_id) VALUES(?)", new Object[]{id});
            d.setTransactionSuccessful();
        } finally { d.endTransaction(); }
    }

    /** Items without an item vector, {id, text for Meaning.item}: kept items, the newest Feed cards, then cards swiped left in the last 60 days. At most limit. */
    List<String[]> itemsForVectors(int limit) {
        List<String[]> out = new ArrayList<>();
        String sel = "SELECT i.id, i.title, i.excerpt, i.article FROM items i JOIN sources s ON s.id=i.source_id WHERE i.id NOT IN (SELECT item_id FROM ivec) AND ";
        String[] q = {sel + "i.state=" + KEPT + " ORDER BY i.kept_at DESC LIMIT " + limit,
                      sel + "i.state=" + NEW + " AND s.enabled=1 AND s.kind<>'path' ORDER BY " + WHEN + " DESC LIMIT " + limit,
                      sel + "i.state=" + LESS + " AND s.kind<>'path' AND i.kept_at>" + (System.currentTimeMillis() - LESS_DAYS * Recall.DAY) + " ORDER BY i.kept_at DESC LIMIT " + limit};
        for (String sql : q) {
            try (Cursor c = getReadableDatabase().rawQuery(sql, null)) {
                while (c.moveToNext() && out.size() < limit) {
                    String text = c.getString(2).isEmpty() ? Sanitizer.text(c.getString(3)) : Sanitizer.text(c.getString(2));
                    out.add(new String[]{"" + c.getLong(0), Meaning.item(c.getString(1), text)});
                }
            } catch (RuntimeException ignored) { }
        }
        return out;
    }

    static final long LESS_DAYS = 60;

    /** What near and far depend on: kept and swiped-left items with vectors, and Feed cards with vectors. Same text, nothing to do. */
    String nearSignature() {
        return count("SELECT COUNT(*) FROM ivec v JOIN items i ON i.id=v.item_id WHERE i.state=" + KEPT) + ":" + count("SELECT COALESCE(MAX(i.kept_at)%1000000007,0) FROM ivec v JOIN items i ON i.id=v.item_id WHERE i.state=" + KEPT)
            + ":" + count("SELECT COUNT(*) FROM ivec v JOIN items i ON i.id=v.item_id WHERE i.state=" + LESS) + ":" + count("SELECT COALESCE(MAX(i.kept_at)%1000000007,0) FROM ivec v JOIN items i ON i.id=v.item_id WHERE i.state=" + LESS)
            + ":" + count("SELECT COUNT(*) FROM ivec v JOIN items i ON i.id=v.item_id WHERE i.state=" + NEW);
    }

    /** Works out near and far for every Feed card with a vector (500 newest kept, swiped left in the last 60 days, at most 300). */
    void updateNear() {
        Map<Long, byte[]> kept = vectors("i.state=" + KEPT + " ORDER BY i.kept_at DESC LIMIT 500");
        Map<Long, byte[]> less = vectors("i.state=" + LESS + " AND i.kept_at>" + (System.currentTimeMillis() - LESS_DAYS * Recall.DAY) + " ORDER BY i.kept_at DESC LIMIT 300");
        Map<Long, byte[]> feed = vectors("i.state=" + NEW);
        SQLiteDatabase d = getWritableDatabase();
        d.beginTransaction();
        try {
            for (Map.Entry<Long, byte[]> e : feed.entrySet()) {
                double[] nf = Meaning.nearFar(e.getValue(), kept, less);
                d.execSQL("UPDATE ivec SET near=?, near_id=?, far=? WHERE item_id=?", new Object[]{nf[0], (long) nf[1], nf[2], e.getKey()});
            }
            d.setTransactionSuccessful();
        } finally { d.endTransaction(); }
    }

    private Map<Long, byte[]> vectors(String where) {
        Map<Long, byte[]> out = new HashMap<>();
        try (Cursor c = getReadableDatabase().rawQuery("SELECT v.item_id, v.v FROM ivec v JOIN items i ON i.id=v.item_id WHERE " + where, null)) {
            while (c.moveToNext()) out.put(c.getLong(0), c.getBlob(1));
        } catch (RuntimeException ignored) { }
        return out;
    }

    /** {meaning part of the score, its reason} for the Feed cards that have a vector. */
    private Map<Long, Object[]> feedMeaning() {
        Map<Long, Object[]> out = new HashMap<>();
        try (Cursor c = getReadableDatabase().rawQuery("SELECT v.item_id, v.near, v.far, COALESCE(k.title,'') FROM ivec v JOIN items i ON i.id=v.item_id LEFT JOIN items k ON k.id=v.near_id AND k.state=" + KEPT + " WHERE i.state=" + NEW, null)) {
            while (c.moveToNext()) out.put(c.getLong(0), new Object[]{Meaning.boost(c.getDouble(1), c.getDouble(2)), Meaning.why(c.getDouble(1), c.getString(3), c.getDouble(2))});
        } catch (RuntimeException ignored) { }
        return out;
    }

    void saveItemVectors(List<Long> ids, List<byte[]> vs) {
        SQLiteDatabase d = getWritableDatabase();
        d.beginTransaction();
        try {
            for (int k = 0; k < ids.size() && k < vs.size(); k++) d.execSQL("INSERT OR REPLACE INTO ivec(item_id, v) VALUES(?,?)", new Object[]{ids.get(k), vs.get(k)});
            // expired cards need no vector any more; cards swiped left keep theirs for the Feed order
            d.execSQL("DELETE FROM ivec WHERE item_id IN (SELECT id FROM items WHERE state=" + DONE + ")");
            d.setTransactionSuccessful();
        } finally { d.endTransaction(); }
    }

    List<Related.Hit> relatedHits(long id, int limit) {
        List<Related.Hit> none = new ArrayList<>();
        try {
            SQLiteDatabase d = getReadableDatabase();
            int n = count("SELECT COUNT(*) FROM items WHERE state=" + KEPT + " AND id<>" + id);
            if (n < 2) return none;
            String title = "", text = "", hl = "";
            try (Cursor c = d.rawQuery("SELECT title, article, html, excerpt FROM items WHERE id=?", new String[]{"" + id})) {
                if (!c.moveToFirst()) return none;
                title = c.getString(0);
                String body = !c.getString(1).isEmpty() ? c.getString(1) : (!c.getString(2).isEmpty() ? c.getString(2) : c.getString(3));
                text = Sanitizer.text(body);
            }
            StringBuilder hb = new StringBuilder();
            try (Cursor h = d.rawQuery("SELECT text FROM highlights WHERE item_id=?", new String[]{"" + id})) { while (h.moveToNext()) hb.append(h.getString(0)).append(' '); }
            hl = hb.toString();
            flushIndex();
            long lo = id * 1000, hi = id * 1000 + 999;
            List<String> cands = Related.candidates(title, hl, text);
            if (cands.size() > REL_CANDIDATES) cands = new ArrayList<>(cands.subList(0, REL_CANDIDATES));
            Map<String, Integer> df = new HashMap<>();
            for (String w : cands) {
                try (Cursor c = d.rawQuery("SELECT COUNT(DISTINCT docid/1000) FROM fts WHERE fts MATCH ? AND docid NOT BETWEEN ? AND ?", new String[]{w + "*", "" + lo, "" + hi})) {
                    df.put(w, c.moveToFirst() ? c.getInt(0) : 0);
                }
            }
            List<String> words = Related.rarest(cands, df, n);
            String match = Related.matchQuery(words);
            if (match.isEmpty()) return none;
            List<Passages.Passage> ps = new ArrayList<>();
            try (Cursor c = d.rawQuery("SELECT docid, kind, text FROM fts WHERE fts MATCH ? AND docid NOT BETWEEN ? AND ? LIMIT 400", new String[]{match, "" + lo, "" + hi})) {
                while (c.moveToNext()) ps.add(new Passages.Passage(c.getLong(0) / 1000, c.getString(1), c.getString(2)));
            }
            return Related.rank(id, words, ps, df, n, limit);
        } catch (RuntimeException e) { return none; } // for example a phone without FTS4
    }

    // ---- One Story, Many Sources ----

    /**
     * Groups the unread items of the last three days that tell one story. The first id of each group in `order` stays and gets the
     * others as {id, title, source, link}; the others are removed from `order`. Ids in a group but not in `order` count as sources too.
     */
    Map<Long, JSONArray> collapse(List<Long> order) {
        Map<Long, JSONArray> out = new HashMap<>();
        long now = System.currentTimeMillis();
        List<Clusters.Item> items = new ArrayList<>();
        try (Cursor c = getReadableDatabase().rawQuery("SELECT i.id, i.title, i.link, CASE WHEN s.name='' THEN s.url ELSE s.name END, " + WHEN + ", v.v FROM items i JOIN sources s ON s.id=i.source_id LEFT JOIN ivec v ON v.item_id=i.id WHERE i.state=" + NEW + " AND s.enabled=1 AND s.kind<>'path' AND " + WHEN + ">" + (now - Clusters.WINDOW_MS) + " ORDER BY " + WHEN + " DESC LIMIT " + Clusters.MAX_ITEMS, null)) {
            while (c.moveToNext()) { Clusters.Item it = new Clusters.Item(c.getLong(0), c.getString(1), c.getString(2), c.getString(3), c.getLong(4)); it.vec = c.isNull(5) ? null : c.getBlob(5); items.add(it); }
        }
        Map<Long, Integer> pos = new HashMap<>();
        for (int i = 0; i < order.size(); i++) pos.put(order.get(i), i);
        java.util.Set<Long> drop = new java.util.HashSet<>();
        try {
            for (List<Clusters.Item> g : Clusters.group(items, now)) {
                Clusters.Item lead = null;
                for (Clusters.Item it : g) if (pos.containsKey(it.id) && (lead == null || pos.get(it.id) < pos.get(lead.id))) lead = it;
                if (lead == null) continue;
                JSONArray a = new JSONArray();
                for (Clusters.Item it : g) {
                    if (it == lead) continue;
                    JSONObject o = new JSONObject();
                    o.put("id", "" + it.id); o.put("title", it.title); o.put("source", it.source); o.put("link", it.link);
                    a.put(o);
                    drop.add(it.id);
                }
                out.put(lead.id, a);
            }
        } catch (Exception ignored) { }
        order.removeAll(drop);
        return out;
    }

    private void createPaths(SQLiteDatabase d) {
        d.execSQL("CREATE TABLE paths(topic TEXT PRIMARY KEY, md TEXT NOT NULL, searches TEXT NOT NULL DEFAULT '[]', created INTEGER NOT NULL)");
    }

    /** v20: kind is concept, application, reference or "" (older cards); dropped = 1 for a card you said is not useful. */
    private void cardsV20(SQLiteDatabase d) {
        d.execSQL("ALTER TABLE cards ADD COLUMN kind TEXT NOT NULL DEFAULT ''");
        d.execSQL("ALTER TABLE cards ADD COLUMN dropped INTEGER NOT NULL DEFAULT 0");
    }

    /** One row per resource of an earlier path: done, know, notforme, hard or skipped (PathHistory). */
    private void createPathLog(SQLiteDatabase d) {
        d.execSQL("CREATE TABLE IF NOT EXISTS path_log(topic TEXT NOT NULL COLLATE NOCASE, link TEXT NOT NULL, title TEXT NOT NULL DEFAULT '', step TEXT NOT NULL DEFAULT '', state TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(topic, link))");
    }

    /** v18: a path made by Learn fast is a source of kind "path"; plan holds its steps and their item ids as JSON. */
    private void pathsV18(SQLiteDatabase d) {
        d.execSQL("ALTER TABLE paths ADD COLUMN source_id INTEGER NOT NULL DEFAULT 0");
        d.execSQL("ALTER TABLE paths ADD COLUMN used INTEGER NOT NULL DEFAULT 0");
        d.execSQL("ALTER TABLE paths ADD COLUMN plan TEXT NOT NULL DEFAULT ''");
    }

    private void createCards(SQLiteDatabase d) {
        // hl_id set: the card asks about a highlight (text and note are read from it); otherwise front and back hold a question and answer
        d.execSQL("CREATE TABLE cards(id INTEGER PRIMARY KEY, item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE, hl_id INTEGER REFERENCES highlights(id) ON DELETE CASCADE, front TEXT NOT NULL DEFAULT '', back TEXT NOT NULL DEFAULT '', due INTEGER NOT NULL, step INTEGER NOT NULL DEFAULT 0, last INTEGER NOT NULL DEFAULT 0)");
    }

    private void createHighlights(SQLiteDatabase d) {
        d.execSQL("CREATE TABLE highlights(id INTEGER PRIMARY KEY, item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE, text TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL)");
    }

    private void createTopics(SQLiteDatabase d) {
        d.execSQL("CREATE TABLE topics(id INTEGER PRIMARY KEY, phrase TEXT UNIQUE NOT NULL, weight INTEGER NOT NULL DEFAULT 3)");
        for (String[] t : DEFAULT_TOPICS) {
            ContentValues v = new ContentValues(); v.put("phrase", t[0]); v.put("weight", Integer.parseInt(t[1]));
            d.insertWithOnConflict("topics", null, v, SQLiteDatabase.CONFLICT_IGNORE);
        }
    }

    private String readAsset(String name) throws Exception {
        try (InputStream in = ctx.getAssets().open(name)) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] b = new byte[8192];
            for (int n; (n = in.read(b)) > 0; ) out.write(b, 0, n);
            return out.toString("UTF-8");
        }
    }

    long addSource(String url, String name, String topic) {
        ContentValues v = new ContentValues();
        v.put("url", url); v.put("name", name); v.put("topic", topic); v.put("custom", 1);
        return addOrBack(v);
    }
    /** Adds a source, or brings back one that was removed. -1 when it is in the list already. */
    private long addOrBack(ContentValues v) {
        SQLiteDatabase d = getWritableDatabase();
        long id = d.insertWithOnConflict("sources", null, v, SQLiteDatabase.CONFLICT_IGNORE);
        if (id != -1) return id;
        try (Cursor c = d.rawQuery("SELECT id FROM sources WHERE url=? AND removed=1", new String[]{v.getAsString("url")})) {
            if (!c.moveToFirst()) return -1;
            id = c.getLong(0);
        }
        ContentValues b = new ContentValues();
        b.put("removed", 0); b.put("enabled", 1); b.put("last_ok", 0); b.put("last_error", ""); b.put("retry_after", 0);
        d.update("sources", b, "id=?", new String[]{"" + id});
        return id;
    }
    /** A search on an open API. The address column holds a stable key; the real request address is built when fetching. */
    long addQuerySource(String kind, String query, String topic) {
        ContentValues v = new ContentValues();
        v.put("url", QuerySource.key(kind, query)); v.put("kind", kind); v.put("query", QuerySource.clean(query)); v.put("topic", topic); v.put("custom", 1);
        return addOrBack(v);
    }

    static final class Src { String url, kind, query; long lastOk, retryAfter; }
    Src source(long id) {
        try (Cursor c = getReadableDatabase().rawQuery("SELECT url, kind, query, last_ok, retry_after FROM sources WHERE id=?", new String[]{"" + id})) {
            if (!c.moveToFirst()) return null;
            Src s = new Src();
            s.url = c.getString(0); s.kind = c.getString(1); s.query = c.getString(2); s.lastOk = c.getLong(3); s.retryAfter = c.getLong(4);
            return s;
        }
    }

    boolean hasKey(String key) {
        try (Cursor c = getReadableDatabase().rawQuery("SELECT 1 FROM items WHERE key=?", new String[]{key})) { return c.moveToFirst(); }
    }

    /** Papers among the items in this state: {Semantic Scholar id, title}, newest first. */
    List<String[]> paperSeeds(int state, int limit) {
        List<String[]> out = new ArrayList<>();
        try (Cursor c = getReadableDatabase().rawQuery("SELECT link, title FROM items WHERE state=" + state + " AND link<>'' ORDER BY kept_at DESC, id DESC LIMIT 200", null)) {
            while (c.moveToNext() && out.size() < limit) {
                String id = QuerySource.paperId(c.getString(0));
                if (!id.isEmpty()) out.add(new String[]{id, c.getString(1)});
            }
        }
        return out;
    }

    void setEnabled(long id, boolean on) {
        ContentValues v = new ContentValues(); v.put("enabled", on ? 1 : 0);
        getWritableDatabase().update("sources", v, "id=?", new String[]{"" + id});
    }
    /**
     * Takes a source out of the list for good. Its row stays, hidden and switched off: so no update adds it again, what was kept
     * still has its name, and what was read or swiped away is not offered again if the source comes back. A learning path goes with its steps.
     */
    void removeSource(long id) {
        SQLiteDatabase d = getWritableDatabase();
        ContentValues v = new ContentValues(); v.put("enabled", 0); v.put("removed", 1);
        d.update("sources", v, "id=?", new String[]{"" + id});
        try (Cursor c = d.rawQuery("SELECT 1 FROM sources WHERE id=? AND kind='path'", new String[]{"" + id})) { if (!c.moveToFirst()) return; }
        d.delete("paths", "source_id=? AND source_id>0", new String[]{"" + id}); // a learning path is archived: its .md file stays, kept items stay in the Stash
        d.delete("items", "source_id=? AND state<>" + KEPT, new String[]{"" + id});
        d.delete("sources", "id=? AND NOT EXISTS (SELECT 1 FROM items WHERE source_id=sources.id)", new String[]{"" + id});
    }
    /** Undo of a removal. */
    void restoreSource(long id, boolean on) {
        ContentValues v = new ContentValues(); v.put("removed", 0); v.put("enabled", on ? 1 : 0);
        getWritableDatabase().update("sources", v, "id=?", new String[]{"" + id});
    }

    long[] sourceIds(boolean enabledOnly) {
        try (Cursor c = getReadableDatabase().rawQuery("SELECT id FROM sources" + (enabledOnly ? " WHERE enabled=1" : "") + " ORDER BY id", null)) {
            long[] out = new long[c.getCount()];
            for (int i = 0; c.moveToNext(); i++) out[i] = c.getLong(0);
            return out;
        }
    }
    String sourceUrl(long id) {
        try (Cursor c = getReadableDatabase().rawQuery("SELECT url FROM sources WHERE id=?", new String[]{"" + id})) { return c.moveToFirst() ? c.getString(0) : null; }
    }
    long retryAfter(long id) {
        try (Cursor c = getReadableDatabase().rawQuery("SELECT retry_after FROM sources WHERE id=?", new String[]{"" + id})) { return c.moveToFirst() ? c.getLong(0) : 0; }
    }
    /** Why the last refresh of a source failed; "" when it did not. */
    String sourceError(long id) {
        try (Cursor c = getReadableDatabase().rawQuery("SELECT last_error FROM sources WHERE id=?", new String[]{"" + id})) { return c.moveToFirst() ? c.getString(0) : ""; }
    }
    void sourceFailed(long id, String message, long retryAfter) {
        ContentValues v = new ContentValues(); v.put("last_error", message); v.put("retry_after", retryAfter);
        getWritableDatabase().update("sources", v, "id=?", new String[]{"" + id});
    }

    /** Stores new items. Items already known (same link) are left alone, so Keep and Done survive a refresh. */
    int store(long sourceId, FeedParser.Feed f, long now) {
        SQLiteDatabase d = getWritableDatabase();
        int added = 0;
        d.beginTransaction();
        try {
            ContentValues u = new ContentValues();
            u.put("last_ok", now); u.put("last_error", ""); u.put("retry_after", 0);
            d.update("sources", u, "id=?", new String[]{"" + sourceId});
            if (!f.title.isEmpty()) {
                ContentValues nm = new ContentValues(); nm.put("name", f.title);
                d.update("sources", nm, "id=? AND name=''", new String[]{"" + sourceId});
            }
            for (FeedParser.Item i : f.items) {
                String html = Sanitizer.clean(i.body);
                String plain = Sanitizer.text(html);
                ContentValues v = new ContentValues();
                v.put("source_id", sourceId); v.put("key", i.uid); v.put("title", i.title);
                v.put("excerpt", Sanitizer.shorten(plain, 300)); v.put("html", html);
                v.put("because", i.because); v.put("audio", i.audio == null ? "" : i.audio);
                v.put("author", i.author == null ? "" : i.author);
                v.put("full", i.fromContent && Sanitizer.words(plain) >= 250 ? 1 : 0);
                v.put("link", i.link); v.put("pub", i.published); v.put("fetched", now);
                v.put("mins", Math.max(1, Math.round(Sanitizer.words(plain) / 220f)));
                String twin = YouTube.twinKey(i.uid); // a Short has one address in the feed and another in the API
                if (!twin.isEmpty()) try (Cursor c = d.rawQuery("SELECT 1 FROM items WHERE key=?", new String[]{twin})) { if (c.moveToFirst()) continue; }
                if (d.insertWithOnConflict("items", null, v, SQLiteDatabase.CONFLICT_IGNORE) != -1) { added++; continue; }
                if (i.audio != null && !i.audio.isEmpty()) d.execSQL("UPDATE items SET audio=? WHERE key=? AND audio=''", new Object[]{i.audio, i.uid});
                if (i.author != null && !i.author.isEmpty()) d.execSQL("UPDATE items SET author=? WHERE key=? AND author=''", new Object[]{i.author, i.uid});
            }
            // never drop kept items; drop the oldest of the rest beyond the cap
            d.execSQL("DELETE FROM items WHERE state<>" + KEPT + " AND source_id NOT IN " + ACTIVE_PATHS + " AND id NOT IN (SELECT id FROM items i WHERE state<>" + KEPT + " ORDER BY " + WHEN + " DESC LIMIT " + MAX_ITEMS + ")");
            // an unkept card disappears 30 days after it arrived; it is marked done, so it is not offered again
            d.execSQL("UPDATE items SET state=" + DONE + ", html='', article='' WHERE state=" + NEW + " AND source_id NOT IN " + ACTIVE_PATHS + " AND fetched < " + FeedFilter.cutoff(now, FeedFilter.EXPIRY_DAYS));
            d.setTransactionSuccessful();
        } finally { d.endTransaction(); }
        return added;
    }

    /** Stores the reader-mode text (sanitised here) and corrects the reading time. */
    void saveArticle(long id, String html) {
        String clean = Sanitizer.clean(html, 400000);
        if (clean.isEmpty()) try (Cursor c = getReadableDatabase().rawQuery("SELECT 1 FROM items WHERE id=? AND article<>''", new String[]{"" + id})) { if (c.moveToFirst()) return; } // nothing never replaces a saved text
        int words = Sanitizer.words(Sanitizer.text(clean));
        ContentValues v = new ContentValues();
        v.put("article", clean); v.put("mins", Math.max(1, Math.round(words / 220f)));
        getWritableDatabase().update("items", v, "id=?", new String[]{"" + id});
        touch(id);
        // an item saved from a page has no excerpt yet; use the start of its text
        getWritableDatabase().execSQL("UPDATE items SET excerpt=? WHERE id=? AND excerpt='Saved from a share.'", new Object[]{Sanitizer.shorten(Sanitizer.text(clean), 300), id});
    }

    /** Items that have Gemini notes, and the learning paths, newest first. The text itself is read with itemJson / pathJson. */
    String notesJson() throws Exception {
        JSONObject out = new JSONObject();
        JSONArray items = new JSONArray(), paths = new JSONArray();
        String has = "(i.ai<>'' OR i.note<>'' OR EXISTS (SELECT 1 FROM highlights h WHERE h.item_id=i.id))";
        try (Cursor c = getReadableDatabase().rawQuery("SELECT i.id, i.title, CASE WHEN s.name='' THEN s.url ELSE s.name END, " + WHEN + ", i.ai, i.note, (SELECT text FROM highlights h WHERE h.item_id=i.id ORDER BY h.id LIMIT 1), (SELECT COUNT(*) FROM highlights h WHERE h.item_id=i.id), i.state FROM items i JOIN sources s ON s.id=i.source_id WHERE " + has + " AND (i.state=" + KEPT + " OR i.ai<>'') ORDER BY i.kept_at DESC, i.id DESC", null)) {
            while (c.moveToNext()) {
                JSONObject o = new JSONObject();
                o.put("id", "" + c.getLong(0)); o.put("title", c.getString(1)); o.put("source", c.getString(2)); o.put("pub", c.getLong(3));
                String first = !c.getString(5).isEmpty() ? c.getString(5) : (c.getString(6) != null ? c.getString(6) : c.getString(4));
                o.put("snippet", Sanitizer.shorten(first.replaceAll("[#*_>`\\-]+", " ").replaceAll("\\s+", " ").trim(), 160));
                o.put("hl", c.getInt(7)); o.put("note", !c.getString(5).isEmpty()); o.put("ai", !c.getString(4).isEmpty()); o.put("kept", c.getInt(8) == KEPT);
                items.put(o);
            }
        }
        try (Cursor c = getReadableDatabase().rawQuery("SELECT topic, created FROM paths ORDER BY created DESC", null)) {
            while (c.moveToNext()) { JSONObject o = new JSONObject(); o.put("topic", c.getString(0)); o.put("created", c.getLong(1)); paths.put(o); }
        }
        JSONArray weeks = new JSONArray();
        java.util.TimeZone tz = java.util.TimeZone.getDefault();
        try (Cursor c = getReadableDatabase().rawQuery("SELECT start FROM weeks ORDER BY start DESC", null)) {
            while (c.moveToNext()) { JSONObject o = new JSONObject(); o.put("start", "" + c.getLong(0)); o.put("title", WeekNote.title(c.getLong(0), tz)); weeks.put(o); }
        } catch (RuntimeException ignored) { }
        out.put("items", items); out.put("paths", paths); out.put("weeks", weeks);
        return out.toString();
    }
    String itemLink(long id) {
        try (Cursor c = getReadableDatabase().rawQuery("SELECT link FROM items WHERE id=?", new String[]{"" + id})) { return c.moveToFirst() ? c.getString(0) : ""; }
    }

    void setState(long id, int state) {
        ContentValues v = new ContentValues(); v.put("state", state);
        // a finished item no longer needs its text; the row stays so the item is not offered again
        if (state == KEPT || state == LESS) v.put("kept_at", System.currentTimeMillis());
        if (state != KEPT) v.put("star", 0);
        if (state == DONE || state == LESS) { v.put("html", ""); v.put("article", ""); }
        SQLiteDatabase d = getWritableDatabase();
        if (state == KEPT) { // keep the first kept date when an item is kept again
            try (Cursor c = d.rawQuery("SELECT kept_at, state FROM items WHERE id=?", new String[]{"" + id})) {
                if (c.moveToFirst() && c.getLong(0) > 0 && c.getInt(1) == KEPT) v.remove("kept_at");
            }
        }
        d.update("items", v, "id=?", new String[]{"" + id});
        touch(id);
    }
    /** The star of a kept item: it stands first in the Stash. */
    void setStar(long id, boolean on) {
        ContentValues v = new ContentValues(); v.put("star", on ? 1 : 0);
        getWritableDatabase().update("items", v, "id=? AND state=" + KEPT, new String[]{"" + id});
    }

    /** A swipe on the Feed: the unread items among these become kept or less. Nothing is erased yet, so restore() loses nothing. Returns the ids changed. */
    List<Long> mark(List<Long> ids, boolean keep) {
        List<Long> changed = new ArrayList<>();
        SQLiteDatabase d = getWritableDatabase();
        for (long id : ids) {
            ContentValues v = new ContentValues(); v.put("state", keep ? KEPT : LESS);
            v.put("kept_at", System.currentTimeMillis()); // for a less item: when it was swiped left, so the Learner can let it fade
            if (d.update("items", v, "id=? AND state=" + NEW, new String[]{"" + id}) > 0) { changed.add(id); touch(id); usePath(id); }
        }
        return changed;
    }

    /** Undo of a swipe: the item is unread again. */
    void restore(long id) {
        ContentValues v = new ContentValues(); v.put("state", NEW); v.put("kept_at", 0);
        getWritableDatabase().update("items", v, "id=?", new String[]{"" + id});
        touch(id);
    }

    /** Once a "less" swipe is final the item no longer needs its text. */
    void dropText(long id) {
        ContentValues v = new ContentValues(); v.put("html", ""); v.put("article", "");
        getWritableDatabase().update("items", v, "id=? AND state=" + LESS, new String[]{"" + id});
    }

    private static JSONObject card(Cursor c) throws Exception {
        JSONObject o = new JSONObject();
        o.put("id", "" + c.getLong(0)); o.put("title", c.getString(1)); o.put("excerpt", c.getString(2)); o.put("pub", c.getLong(3));
        o.put("mins", c.getInt(4)); o.put("source", c.getString(5)); o.put("topic", c.getString(6)); o.put("state", c.getInt(7));
        o.put("kind", FeedParser.kindOf(c.getString(9), c.getString(10)));
        return o;
    }
    private static final String CARD = "SELECT i.id, i.title, i.excerpt, " + WHEN + ", i.mins, CASE WHEN s.name='' THEN s.url ELSE s.name END, s.topic, i.state, i.because, i.link, i.audio, i.source_id, i.author, i.kept_at, i.star FROM items i JOIN sources s ON s.id=i.source_id";

    /** The unread items, ordered by the explainable score. Each card carries a "why" sentence. */
    String feedJson() throws Exception { return feedJson(new FeedFilter.Filters()); }

    /** Same, but only the cards that pass the reader's filters; "newest" orders by date instead of the score. */
    String feedJson(FeedFilter.Filters f) throws Exception {
        List<Ranker.Topic> topics = topicList(), rankBy = studied(topics);
        String want = f.topic.toLowerCase(java.util.Locale.ROOT);
        List<Ranker.Doc> docs = new ArrayList<>();
        Map<Long, JSONObject> cards = new HashMap<>();
        Map<Long, Ranker.Cand> info = new HashMap<>();
        Map<Long, Object[]> meaning = feedMeaning();
        try (Cursor c = getReadableDatabase().rawQuery(CARD + " WHERE i.state=" + NEW + " AND s.enabled=1 AND s.kind<>'path' ORDER BY " + WHEN + " DESC, i.id DESC LIMIT " + RANK_POOL, null)) {
            while (c.moveToNext()) {
                JSONObject o = card(c);
                boolean topicOk = false;
                if (!want.isEmpty()) {
                    topicOk = c.getString(6).toLowerCase(java.util.Locale.ROOT).equals(want);
                    if (!topicOk) for (String t : Ranker.matchedTopics(c.getString(1) + " " + c.getString(2), topics)) if (t.toLowerCase(java.util.Locale.ROOT).equals(want)) { topicOk = true; break; }
                }
                if (!FeedFilter.accept(f, o.getString("kind"), topicOk, c.getLong(11), c.getString(1), c.getString(2))) continue;
                long id = c.getLong(0);
                int mins = Ranker.minutes(o.getString("kind"), c.getInt(4));
                if (f.maxMins > 0 && mins > f.maxMins) continue;
                info.put(id, new Ranker.Cand(mins, c.getLong(11), c.getString(5)));
                cards.put(id, o);
                Ranker.Doc doc = new Ranker.Doc(id, c.getString(1), c.getString(2), c.getLong(3), c.getString(8), c.getLong(11), c.getString(5), o.getString("kind")).by(c.getString(12), c.getInt(4));
                Object[] m = meaning.get(id);
                if (m != null) { doc.meaning = (Double) m[0]; doc.meaningWhy = (String) m[1]; }
                docs.add(doc);
            }
        }
        JSONArray a = new JSONArray();
        List<Long> order = new ArrayList<>();
        Map<Long, String> whys = new HashMap<>();
        java.util.Set<Long> surprises = new java.util.HashSet<>();
        // Newest still scores: the score picks the surprises, and the other cards stay in date order without a reason line
        if (!f.newest || f.plain()) {
            List<Ranker.Scored> ranked = Ranker.rank(docs, rankBy, labels(), System.currentTimeMillis());
            if (f.newest) ranked = Ranker.inOrder(ranked, docs);
            if (f.plain()) {
                for (Ranker.Pick p : Ranker.mix(ranked, info, surprisePenalties(), f.newest)) {
                    order.add(p.id);
                    if (p.surprise) surprises.add(p.id);
                    if (p.surprise || !f.newest) whys.put(p.id, p.why);
                }
            } else {
                for (Ranker.Scored r : Ranker.spread(ranked, info)) { order.add(r.id); whys.put(r.id, r.why); }
            }
        } else {
            for (Ranker.Doc d : docs) order.add(d.id);
        }
        Map<Long, JSONArray> also = collapse(order);
        for (long id : order) {
            if (a.length() >= FEED_LIMIT) break;
            JSONObject o = cards.get(id);
            if (whys.containsKey(id)) o.put("why", whys.get(id));
            if (surprises.contains(id)) o.put("surprise", true);
            if (also.containsKey(id)) o.put("also", also.get(id));
            a.put(o);
        }
        return a.toString();
    }

    private Map<Long, Integer> surprisePenalties() {
        Map<Long, Integer> pen = new HashMap<>();
        try (Cursor c = getReadableDatabase().rawQuery("SELECT id, surprise_less FROM sources WHERE surprise_less>0", null)) {
            while (c.moveToNext()) pen.put(c.getLong(0), c.getInt(1));
        }
        return pen;
    }

    /** After a Semantic Scholar key is saved: ask again now instead of waiting out an earlier "slow down". */
    void clearS2Backoff() {
        getWritableDatabase().execSQL("UPDATE sources SET retry_after=0, last_error='' WHERE kind IN ('" + QuerySource.S2 + "','" + QuerySource.RECS + "')");
        getWritableDatabase().execSQL("UPDATE sources SET last_ok=0 WHERE kind IN ('" + QuerySource.S2 + "','" + QuerySource.RECS + "')");
    }

    /** After an OpenAlex key is saved: ask again now instead of waiting out an earlier "slow down". */
    void clearOaBackoff() {
        getWritableDatabase().execSQL("UPDATE sources SET retry_after=0, last_error='', last_ok=0 WHERE kind='" + QuerySource.OA + "'");
    }

    /** A surprise swiped left: surprises from that source become rarer, and stop after three. */
    void surpriseLess(long item) {
        getWritableDatabase().execSQL("UPDATE sources SET surprise_less=surprise_less+1 WHERE id=(SELECT source_id FROM items WHERE id=?)", new Object[]{item});
    }

    /** What the Learner learns from: the last 300 kept items and the last 300 swiped left, each with its source and date. */
    private List<Learner.Label> labels() {
        List<Learner.Label> out = new ArrayList<>();
        for (int state : new int[]{KEPT, LESS}) {
            String order = state == KEPT ? "i.kept_at DESC, i.id DESC" : "i.id DESC";
            String skip = state == LESS ? " AND i.source_id NOT IN " + PATHS : ""; // a learning path step swiped left is only skipped
            try (Cursor c = getReadableDatabase().rawQuery("SELECT i.title, i.excerpt, i.source_id, i.link, i.audio, CASE WHEN i.kept_at>0 THEN i.kept_at ELSE i.fetched END, i.author, i.mins FROM items i WHERE i.state=" + state + skip + " ORDER BY " + order + " LIMIT 300", null)) {
                while (c.moveToNext()) out.add(new Learner.Label(c.getString(0), c.getString(1), c.getLong(2), FeedParser.kindOf(c.getString(3), c.getString(4)), c.getLong(5), state == KEPT).by(c.getString(6), c.getInt(7)));
            }
        }
        // quiet signals from the last 30 days, for items you neither kept nor swiped left: articles you read for a while
        // (cards only scrolled past taught their source, which no longer sinks since v1.26)
        long since = System.currentTimeMillis() - 30L * 86400000L;
        try (Cursor c = getReadableDatabase().rawQuery("SELECT i.title, i.excerpt, i.source_id, i.link, i.audio, i.opened_at, i.author, i.mins FROM items i WHERE i.state IN (" + NEW + "," + DONE + ") AND i.source_id NOT IN " + PATHS + " AND i.opened_at>? ORDER BY i.id DESC LIMIT 1000",
                new String[]{"" + since})) {
            while (c.moveToNext())
                out.add(new Learner.Label(c.getString(0), c.getString(1), c.getLong(2), FeedParser.kindOf(c.getString(3), c.getString(4)), c.getLong(5), true,
                    Learner.READ_WEIGHT, false).by(c.getString(6), c.getInt(7)));
        }
        return out;
    }

    /** Cards looked at in the Feed (ids in a comma separated list): only the first look is stored. */
    void markSeen(List<Long> ids) {
        if (ids.isEmpty()) return;
        StringBuilder in = new StringBuilder();
        for (long id : ids) { if (in.length() > 0) in.append(','); in.append(id); }
        getWritableDatabase().execSQL("UPDATE items SET seen=" + System.currentTimeMillis() + " WHERE seen=0 AND id IN (" + in + ")");
    }

    /** An article read for at least half a minute. */
    void markOpened(long id) {
        getWritableDatabase().execSQL("UPDATE items SET opened_at=" + System.currentTimeMillis() + " WHERE opened_at=0 AND id=" + id);
    }

    /** Your topics and the subject whose cards you study: both decide what stands high in the Feed. */
    private List<Ranker.Topic> studied(List<Ranker.Topic> own) {
        android.content.SharedPreferences p = ctx.getSharedPreferences("stash", Context.MODE_PRIVATE);
        List<String> words = new ArrayList<>();
        for (String w : p.getString(STUDY_WORDS, "").split("\n")) if (!w.trim().isEmpty()) words.add(w.trim());
        return Ranker.withStudy(own, p.getString(STUDY, ""), words);
    }

    private List<Ranker.Topic> topicList() {
        List<Ranker.Topic> out = new ArrayList<>();
        try (Cursor c = getReadableDatabase().rawQuery("SELECT phrase, weight FROM topics", null)) {
            while (c.moveToNext()) out.add(new Ranker.Topic(c.getString(0), c.getInt(1)));
        }
        return out;
    }

    String topicsJson() throws Exception {
        JSONArray a = new JSONArray();
        try (Cursor c = getReadableDatabase().rawQuery("SELECT id, phrase, weight FROM topics ORDER BY weight DESC, phrase COLLATE NOCASE", null)) {
            while (c.moveToNext()) {
                JSONObject o = new JSONObject();
                o.put("id", "" + c.getLong(0)); o.put("phrase", c.getString(1)); o.put("weight", c.getInt(2));
                o.put("path", pathProgress(c.getString(1)));
                a.put(o);
            }
        }
        return a.toString();
    }
    boolean addTopic(String phrase) {
        String p = Sanitizer.collapse(phrase == null ? "" : phrase);
        if (p.isEmpty() || p.length() > 60) return false;
        ContentValues v = new ContentValues(); v.put("phrase", p); v.put("weight", 3);
        return getWritableDatabase().insertWithOnConflict("topics", null, v, SQLiteDatabase.CONFLICT_IGNORE) != -1;
    }
    void setTopicWeight(long id, int weight) {
        ContentValues v = new ContentValues(); v.put("weight", Math.max(0, Math.min(5, weight)));
        getWritableDatabase().update("topics", v, "id=?", new String[]{"" + id});
    }
    void removeTopic(long id) { getWritableDatabase().delete("topics", "id=?", new String[]{"" + id}); }

    String keptJson() throws Exception {
        JSONArray a = new JSONArray();
        List<Ranker.Topic> topics = topicList();
        try (Cursor c = getReadableDatabase().rawQuery(CARD + " WHERE i.state=" + KEPT + " ORDER BY i.kept_at DESC, i.id DESC", null)) {
            while (c.moveToNext()) {
                JSONObject o = card(c);
                JSONArray ts = new JSONArray();
                java.util.Set<String> seen = new java.util.HashSet<>();
                String own = c.getString(6);
                if (!own.isEmpty() && seen.add(own.toLowerCase(java.util.Locale.ROOT))) ts.put(own);
                for (String t : Ranker.matchedTopics(c.getString(1) + " " + c.getString(2), topics)) if (seen.add(t.toLowerCase(java.util.Locale.ROOT))) ts.put(t);
                o.put("topics", ts);
                o.put("star", c.getInt(14) != 0); o.put("keptAt", c.getLong(13)); // kept cards and articles stand together, the last one kept first
                o.put("hl", count("SELECT COUNT(*) FROM highlights WHERE item_id=" + c.getLong(0)));
                a.put(o);
            }
        }
        return a.toString();
    }

    String highlightsJson(long item) throws Exception {
        JSONArray a = new JSONArray();
        try (Cursor c = getReadableDatabase().rawQuery("SELECT id, text, note FROM highlights WHERE item_id=? ORDER BY id", new String[]{"" + item})) {
            while (c.moveToNext()) {
                JSONObject o = new JSONObject();
                o.put("id", "" + c.getLong(0)); o.put("text", c.getString(1)); o.put("note", c.getString(2));
                a.put(o);
            }
        }
        return a.toString();
    }
    /** Adds a highlight; the item is kept at the same time, because only kept items are exported. Returns false for empty text. */
    boolean addHighlight(long item, String text) {
        String t = text == null ? "" : text.trim();
        if (t.isEmpty()) return false;
        if (t.length() > 3000) t = t.substring(0, 3000);
        SQLiteDatabase d = getWritableDatabase();
        try (Cursor c = d.rawQuery("SELECT 1 FROM highlights WHERE item_id=? AND text=?", new String[]{"" + item, t})) { if (c.moveToFirst()) return true; }
        ContentValues v = new ContentValues();
        v.put("item_id", item); v.put("text", t); v.put("created", System.currentTimeMillis());
        long hid = d.insert("highlights", null, v);
        if (hid > 0) {
            ContentValues cv = new ContentValues();
            cv.put("item_id", item); cv.put("hl_id", hid); cv.put("due", System.currentTimeMillis() + Recall.DAY);
            d.insert("cards", null, cv);
        }
        setState(item, KEPT);
        touch(item);
        return true;
    }
    void setHighlightNote(long id, String note) {
        ContentValues v = new ContentValues(); v.put("note", note == null ? "" : note.trim());
        getWritableDatabase().update("highlights", v, "id=?", new String[]{"" + id});
        touch(highlightItem(id));
    }
    long highlightItem(long id) {
        try (Cursor c = getReadableDatabase().rawQuery("SELECT item_id FROM highlights WHERE id=?", new String[]{"" + id})) { return c.moveToFirst() ? c.getLong(0) : -1; }
    }
    void removeHighlight(long id) { long item = highlightItem(id); getWritableDatabase().delete("highlights", "id=?", new String[]{"" + id}); touch(item); }
    /** Saves a link shared from another app straight into the Stash. Returns the item id, or -1 when the link is not usable. */
    long addShared(String url, String title) {
        SQLiteDatabase d = getWritableDatabase();
        long now = System.currentTimeMillis();
        ContentValues sv = new ContentValues();
        sv.put("url", "stash:shared"); sv.put("name", "Shared with Stash Reader"); sv.put("kind", "shared"); sv.put("custom", 1);
        d.insertWithOnConflict("sources", null, sv, SQLiteDatabase.CONFLICT_IGNORE);
        long sid;
        try (Cursor c = d.rawQuery("SELECT id FROM sources WHERE url='stash:shared'", null)) { if (!c.moveToFirst()) return -1; sid = c.getLong(0); }
        FeedParser.Item i = new FeedParser.Item();
        i.title = title; i.link = url; i.body = ""; i.published = now;
        FeedParser.Feed f = new FeedParser.Feed();
        FeedParser.add(f, i, "stash:shared");
        if (f.items.isEmpty() || f.items.get(0).link.isEmpty()) return -1;
        i = f.items.get(0);
        ContentValues v = new ContentValues();
        v.put("source_id", sid); v.put("key", i.uid); v.put("title", i.title); v.put("excerpt", "Saved from a share."); v.put("html", "");
        v.put("link", i.link); v.put("pub", now); v.put("fetched", now); v.put("state", KEPT); v.put("kept_at", now);
        long id = d.insertWithOnConflict("items", null, v, SQLiteDatabase.CONFLICT_IGNORE);
        if (id != -1) touch(id);
        if (id == -1) { // the same link is already known, perhaps from a feed: keep that one
            try (Cursor c = d.rawQuery("SELECT id FROM items WHERE key=?", new String[]{i.uid})) { if (!c.moveToFirst()) return -1; id = c.getLong(0); }
            setState(id, KEPT);
        }
        return id;
    }

    private static long dayStart(long now) {
        java.util.Calendar c = java.util.Calendar.getInstance();
        c.setTimeInMillis(now);
        c.set(java.util.Calendar.HOUR_OF_DAY, 0); c.set(java.util.Calendar.MINUTE, 0); c.set(java.util.Calendar.SECOND, 0); c.set(java.util.Calendar.MILLISECOND, 0);
        return c.getTimeInMillis();
    }

    /** What comes back to be read again now, passages and questions with their answers: due, on a kept item, and no more than what is left of today's cap. */
    String recallJson() throws Exception {
        long now = System.currentTimeMillis();
        JSONArray a = new JSONArray();
        int answered = count("SELECT COUNT(*) FROM cards WHERE last>=" + dayStart(now));
        int due = count("SELECT COUNT(*) FROM cards c JOIN items i ON i.id=c.item_id WHERE i.state=" + KEPT + " AND c.dropped=0 AND c.due<=" + now);
        int show = Recall.toShow(answered, due);
        if (show == 0) return a.toString();
        try (Cursor c = getReadableDatabase().rawQuery("SELECT c.id, i.title, CASE WHEN s.name='' THEN s.url ELSE s.name END, c.hl_id, c.front, c.back, h.text, h.note, i.link FROM cards c JOIN items i ON i.id=c.item_id AND i.state=" + KEPT + " JOIN sources s ON s.id=i.source_id LEFT JOIN highlights h ON h.id=c.hl_id WHERE c.dropped=0 AND c.due<=" + now + " ORDER BY c.due LIMIT " + show, null)) {
            while (c.moveToNext()) {
                JSONObject o = new JSONObject();
                o.put("id", "" + c.getLong(0)); o.put("title", c.getString(1)); o.put("source", c.getString(2)); o.put("link", c.getString(8));
                if (c.isNull(3)) { o.put("front", c.getString(4)); o.put("back", c.getString(5)); }
                else {
                    String note = c.getString(7);
                    o.put("front", ""); // a passage you marked; it is shown to be read again, not asked for
                    o.put("back", c.getString(6) + (note == null || note.isEmpty() ? "" : "\n\nMy note: " + note));
                }
                a.put(o);
            }
        }
        return a.toString();
    }

    /** Not useful: this one card never comes again. The item, its highlights and its other cards stay. */
    void recallDrop(long id) {
        getWritableDatabase().execSQL("UPDATE cards SET dropped=1 WHERE id=?", new Object[]{id});
    }

    void recallAnswer(long id, boolean ok) {
        SQLiteDatabase d = getWritableDatabase();
        int step;
        try (Cursor c = d.rawQuery("SELECT step FROM cards WHERE id=?", new String[]{"" + id})) { if (!c.moveToFirst()) return; step = c.getInt(0); }
        long now = System.currentTimeMillis();
        Recall.Next n = Recall.next(step, ok, now);
        ContentValues v = new ContentValues();
        v.put("step", n.step); v.put("due", n.due); v.put("last", now);
        d.update("cards", v, "id=?", new String[]{"" + id});
    }

    void setNote(long item, String note) {
        ContentValues v = new ContentValues(); v.put("note", note == null ? "" : note.trim());
        getWritableDatabase().update("items", v, "id=?", new String[]{"" + item});
        touch(item);
    }

    /** Everything the Markdown note needs, or null when the item is gone or not kept. */
    MarkdownExport.Note noteFor(long id) {
        try (Cursor c = getReadableDatabase().rawQuery("SELECT i.title, CASE WHEN s.name='' THEN s.url ELSE s.name END, i.link, i.pub, i.kept_at, i.note, s.topic, i.excerpt, i.state, i.ai FROM items i JOIN sources s ON s.id=i.source_id WHERE i.id=?", new String[]{"" + id})) {
            if (!c.moveToFirst() || c.getInt(8) != KEPT) return null;
            MarkdownExport.Note n = new MarkdownExport.Note();
            n.title = c.getString(0); n.source = c.getString(1); n.url = c.getString(2); n.published = c.getLong(3); n.keptAt = c.getLong(4); n.note = c.getString(5); n.ai = c.getString(9);
            java.util.Set<String> seen = new java.util.HashSet<>();
            if (!c.getString(6).isEmpty() && seen.add(c.getString(6).toLowerCase(java.util.Locale.ROOT))) n.topics.add(c.getString(6));
            for (String t : Ranker.matchedTopics(n.title + " " + c.getString(7), topicList())) if (seen.add(t.toLowerCase(java.util.Locale.ROOT))) n.topics.add(t);
            try (Cursor h = getReadableDatabase().rawQuery("SELECT text, note FROM highlights WHERE item_id=? ORDER BY id", new String[]{"" + id})) {
                while (h.moveToNext()) n.highlights.add(new MarkdownExport.Highlight(h.getString(0), h.getString(1)));
            }
            return n;
        }
    }
    long[] keptIds() {
        try (Cursor c = getReadableDatabase().rawQuery("SELECT id FROM items WHERE state=" + KEPT + " ORDER BY id", null)) {
            long[] out = new long[c.getCount()];
            for (int i = 0; c.moveToNext(); i++) out[i] = c.getLong(0);
            return out;
        }
    }

    private static String oneLine(String s) { return s == null ? "" : s.replaceAll("\\s+", " ").trim(); }

    /** What the notes request needs for one item: title, link, saved article (HTML), feed text (HTML), audio address; null when gone. */
    String[] notesInput(long id) {
        try (Cursor c = getReadableDatabase().rawQuery("SELECT title, link, article, html, audio FROM items WHERE id=?", new String[]{"" + id})) {
            if (!c.moveToFirst()) return null;
            return new String[]{c.getString(0), c.getString(1), c.getString(2), c.getString(3), c.getString(4)};
        }
    }

    /** The topics you follow, strongest first, as one line for a prompt. */
    String topicNames() {
        StringBuilder b = new StringBuilder();
        int n = 0;
        for (Ranker.Topic t : topicList()) {
            if (t.weight <= 0 || n >= 12) continue;
            if (b.length() > 0) b.append(", ");
            b.append(t.phrase); n++;
        }
        return b.toString();
    }

    /** Saves the AI notes and turns the questions into recall cards (the earlier ones for this item are replaced). */
    void saveAi(long id, String md, List<String[]> questions) {
        SQLiteDatabase d = getWritableDatabase();
        d.beginTransaction();
        try {
            ContentValues v = new ContentValues(); v.put("ai", md);
            d.update("items", v, "id=?", new String[]{"" + id});
            // a card you dropped stays as a marker, so the same question is not made again
            d.delete("cards", "item_id=? AND hl_id IS NULL AND dropped=0", new String[]{"" + id});
            List<String> dropped = new ArrayList<>();
            try (Cursor c = d.rawQuery("SELECT front FROM cards WHERE item_id=? AND hl_id IS NULL AND dropped=1", new String[]{"" + id})) { while (c.moveToNext()) dropped.add(c.getString(0)); }
            questions = Recall.withoutDropped(questions, dropped);
            long now = System.currentTimeMillis();
            List<Long> waiting = new ArrayList<>();
            try (Cursor c = d.rawQuery("SELECT due FROM cards WHERE hl_id IS NULL AND dropped=0 AND last=0 AND due>?", new String[]{"" + now})) { while (c.moveToNext()) waiting.add(c.getLong(0)); }
            long[] dues = Recall.spread(waiting, now, questions.size(), java.util.TimeZone.getDefault());
            for (int k = 0; k < questions.size(); k++) {
                String[] q = questions.get(k);
                ContentValues cv = new ContentValues();
                cv.put("item_id", id); cv.put("front", q[0]); cv.put("back", q[1]); cv.put("kind", q.length > 2 ? q[2] : ""); cv.put("due", dues[k]);
                d.insert("cards", null, cv);
            }
            ContentValues w = new ContentValues(); w.put("ai_wanted", 0);
            d.update("items", w, "id=?", new String[]{"" + id});
            d.setTransactionSuccessful();
        } finally { d.endTransaction(); }
        touch(id);
    }

    /**
     * Titles, sources, links and highlighted passages of the kept items on one topic, for the learning path. Never your own notes.
     * links gets the normalised links of those items, which count as checked.
     */
    String pathMaterial(String topic, java.util.Set<String> links) {
        StringBuilder b = new StringBuilder();
        String want = topic.toLowerCase(java.util.Locale.ROOT);
        List<Ranker.Topic> topics = topicList();
        SQLiteDatabase d = getReadableDatabase();
        int n = 0;
        try (Cursor c = d.rawQuery("SELECT i.id, i.title, CASE WHEN s.name='' THEN s.url ELSE s.name END, i.excerpt, s.topic, i.link FROM items i JOIN sources s ON s.id=i.source_id WHERE i.state=" + KEPT + " ORDER BY i.kept_at DESC, i.id DESC LIMIT 300", null)) {
            while (c.moveToNext() && n < 40 && b.length() < 15000) {
                boolean hit = c.getString(4).toLowerCase(java.util.Locale.ROOT).equals(want);
                if (!hit) for (String t : Ranker.matchedTopics(c.getString(1) + " " + c.getString(3), topics)) if (t.toLowerCase(java.util.Locale.ROOT).equals(want)) { hit = true; break; }
                if (!hit) continue;
                n++;
                b.append("- ").append(oneLine(c.getString(1))).append(" (").append(oneLine(c.getString(2))).append(")").append(c.getString(5).isEmpty() ? "" : " " + c.getString(5)).append("\n");
                if (links != null && !c.getString(5).isEmpty()) links.add(FeedParser.normalizeLink(c.getString(5)));
                try (Cursor h = d.rawQuery("SELECT text FROM highlights WHERE item_id=? ORDER BY id LIMIT 3", new String[]{"" + c.getLong(0)})) {
                    while (h.moveToNext()) {
                        String t = oneLine(h.getString(0));
                        if (t.length() > 300) t = t.substring(0, 300);
                        b.append("  highlight: \"").append(t).append("\"\n");
                    }
                }
            }
        }
        return b.toString();
    }

    // ---- Learn fast: learning paths ----

    /**
     * Stores a checked path as a source of kind "path" with one item per resource, and archives the topic's old path
     * (its source is removed; its kept items stay in the Stash and its .md file stays). Returns the new source id.
     */
    long savePath(String topic, PathFinder.Plan p, String md, long now) {
        SQLiteDatabase d = getWritableDatabase();
        List<Long> old = new ArrayList<>();
        try (Cursor c = d.rawQuery("SELECT source_id FROM paths WHERE topic=? COLLATE NOCASE", new String[]{topic})) { while (c.moveToNext()) old.add(c.getLong(0)); }
        for (long sid : old) if (sid > 0) removeSource(sid);
        d.beginTransaction();
        try {
            d.delete("paths", "topic=? COLLATE NOCASE", new String[]{topic});
            String url = "path:" + topic.toLowerCase(java.util.Locale.ROOT) + ":" + now;
            ContentValues sv = new ContentValues();
            sv.put("url", url); sv.put("name", "Learning path: " + topic); sv.put("topic", topic); sv.put("kind", "path"); sv.put("query", topic); sv.put("custom", 1); sv.put("last_ok", now);
            long sid = d.insert("sources", null, sv);
            if (sid < 0) throw new IllegalStateException("The path could not be saved");
            JSONObject plan = new JSONObject();
            JSONArray steps = new JSONArray();
            int total = 0;
            for (PathFinder.Step st : p.steps) total += st.res.size();
            int k = 0;
            for (int i = 0; i < p.steps.size(); i++) {
                PathFinder.Step st = p.steps.get(i);
                JSONArray ids = new JSONArray();
                for (PathFinder.Res r : st.res) {
                    FeedParser.Item it = new FeedParser.Item();
                    it.title = r.title; it.link = r.url; it.body = ""; it.published = now;
                    FeedParser.Feed f = new FeedParser.Feed();
                    FeedParser.add(f, it, url);
                    if (f.items.isEmpty() || f.items.get(0).link.isEmpty()) continue;
                    it = f.items.get(0);
                    String ex = "Step " + (i + 1) + " of " + p.steps.size() + ": " + st.name + (st.why.isEmpty() ? "" : ". " + st.why);
                    ContentValues v = new ContentValues();
                    v.put("source_id", sid); v.put("key", it.uid); v.put("title", it.title); v.put("excerpt", Sanitizer.shorten(ex, 300)); v.put("html", "");
                    v.put("link", it.link); v.put("pub", now - k); v.put("fetched", now); v.put("mins", Math.max(1, r.minutes)); v.put("author", r.channel);
                    long id = d.insertWithOnConflict("items", null, v, SQLiteDatabase.CONFLICT_IGNORE);
                    if (id == -1) { // known already: a kept item stays where it is; an unread or expired one becomes this step
                        try (Cursor c = d.rawQuery("SELECT id FROM items WHERE key=?", new String[]{it.uid})) { if (c.moveToFirst()) id = c.getLong(0); }
                        if (id == -1) continue;
                        d.execSQL("UPDATE items SET source_id=?, state=" + NEW + ", excerpt=? WHERE id=? AND state IN (" + NEW + "," + DONE + ")", new Object[]{sid, Sanitizer.shorten(ex, 300), id});
                    }
                    r.itemId = id;
                    ids.put(id);
                    k++;
                }
                JSONObject so = new JSONObject();
                so.put("step", st.name); so.put("why", st.why); so.put("search", st.search); so.put("items", ids);
                steps.put(so);
            }
            JSONArray offer = new JSONArray();
            for (String[] ch : PathFinder.offerChannels(p)) { JSONObject o = new JSONObject(); o.put("name", ch[0]); o.put("url", ch[1]); offer.put(o); }
            plan.put("steps", steps); plan.put("offer", offer); plan.put("youtube", p.youtube); plan.put("suggested", p.suggested); plan.put("kept", total); plan.put("from", p.from);
            ContentValues v = new ContentValues();
            v.put("topic", topic); v.put("md", md); v.put("searches", "[]"); v.put("created", now); v.put("source_id", sid); v.put("used", now); v.put("plan", plan.toString());
            d.insertWithOnConflict("paths", null, v, SQLiteDatabase.CONFLICT_REPLACE);
            d.setTransactionSuccessful();
            return sid;
        } catch (org.json.JSONException e) {
            throw new IllegalStateException("The path could not be saved");
        } finally { d.endTransaction(); }
    }

    /** A swipe or a keep on a path step makes that path the one in use. */
    private void usePath(long item) {
        try { getWritableDatabase().execSQL("UPDATE paths SET used=? WHERE source_id>0 AND source_id=(SELECT source_id FROM items WHERE id=?)", new Object[]{System.currentTimeMillis(), item}); } catch (RuntimeException ignored) { }
    }

    // ---- Continue learning: what you did with the steps of earlier paths ----

    /** Writes the state of every step of the topic's current path into path_log; a reason you gave stays. Run before a path is made again. */
    void snapshotPath(String topic) {
        SQLiteDatabase d = getWritableDatabase();
        String plan = "";
        try (Cursor c = d.rawQuery("SELECT plan FROM paths WHERE topic=? COLLATE NOCASE", new String[]{topic})) { if (c.moveToFirst()) plan = c.getString(0); }
        Map<Long, Integer> states = new HashMap<>();
        PathFinder.Plan p = storedPlan(plan, states);
        if (p == null) return;
        for (PathFinder.Step st : p.steps) for (PathFinder.Res r : st.res) {
            try (Cursor c = d.rawQuery("SELECT link, title, state FROM items WHERE id=?", new String[]{"" + r.itemId})) {
                if (c.moveToFirst()) logStep(d, topic, c.getString(0), c.getString(1), st.name, c.getInt(2), "");
            }
        }
    }

    private void logStep(SQLiteDatabase d, String topic, String link, String title, String step, int itemState, String reason) {
        if (link == null || link.isEmpty()) return;
        String before = "";
        try (Cursor c = d.rawQuery("SELECT state FROM path_log WHERE topic=? AND link=?", new String[]{topic, link})) { if (c.moveToFirst()) before = c.getString(0); }
        String st = PathHistory.isReason(reason) ? reason : PathHistory.merge(before, itemState);
        if (st == null || st.equals(before)) return;
        ContentValues v = new ContentValues();
        v.put("topic", topic); v.put("link", link); v.put("title", title == null ? "" : title); v.put("step", step == null ? "" : step);
        v.put("state", st); v.put("at", System.currentTimeMillis());
        d.insertWithOnConflict("path_log", null, v, SQLiteDatabase.CONFLICT_REPLACE);
    }

    /** What you did with the steps of earlier paths on this topic, oldest first. */
    List<PathHistory.Row> pathHistory(String topic) {
        List<PathHistory.Row> out = new ArrayList<>();
        try (Cursor c = getReadableDatabase().rawQuery("SELECT link, title, step, state FROM path_log WHERE topic=? ORDER BY at, rowid", new String[]{topic})) {
            while (c.moveToNext()) out.add(new PathHistory.Row(c.getString(0), c.getString(1), c.getString(2), c.getString(3)));
        }
        return out;
    }

    /** A path step skipped with a reason (know, notforme, hard): it is skipped now, and the reason is kept for the next path. */
    boolean pathReason(long item, String reason) {
        if (!PathHistory.isReason(reason)) return false;
        SQLiteDatabase d = getWritableDatabase();
        String topic = "", link = "", title = "", plan = ""; int state = NEW;
        try (Cursor c = d.rawQuery("SELECT p.topic, i.link, i.title, i.state, p.plan FROM items i JOIN paths p ON p.source_id=i.source_id WHERE i.id=? AND p.source_id>0", new String[]{"" + item})) {
            if (!c.moveToFirst()) return false;
            topic = c.getString(0); link = c.getString(1); title = c.getString(2); state = c.getInt(3); plan = c.getString(4);
        }
        if (state == NEW) { setState(item, LESS); usePath(item); }
        else if (state == KEPT) return false; // a kept step is done; unkeep it first
        String step = "";
        PathFinder.Plan p = storedPlan(plan, new HashMap<Long, Integer>());
        if (p != null) for (PathFinder.Step st : p.steps) for (PathFinder.Res r : st.res) if (r.itemId == item) step = st.name;
        logStep(d, topic, link, title, step, LESS, reason);
        return true;
    }

    /** The reason you gave for one step of the topic's path, or "". */
    private String stepLog(String topic, String link) {
        try (Cursor c = getReadableDatabase().rawQuery("SELECT state FROM path_log WHERE topic=? AND link=?", new String[]{topic, link})) { return c.moveToFirst() ? c.getString(0) : ""; }
    }

    /** The stored plan with its items read back as a Plan (item ids and states); null for a path made before v1.19. */
    private PathFinder.Plan storedPlan(String json, Map<Long, Integer> states) {
        if (json == null || json.isEmpty()) return null;
        try {
            JSONObject o = new JSONObject(json);
            JSONArray st = o.getJSONArray("steps");
            PathFinder.Plan p = new PathFinder.Plan();
            StringBuilder in = new StringBuilder();
            for (int i = 0; i < st.length(); i++) {
                JSONObject s = st.getJSONObject(i);
                PathFinder.Step step = new PathFinder.Step();
                step.name = s.optString("step"); step.why = s.optString("why"); step.search = s.optString("search");
                JSONArray ids = s.getJSONArray("items");
                for (int j = 0; j < ids.length(); j++) {
                    PathFinder.Res r = new PathFinder.Res(); r.itemId = ids.getLong(j); step.res.add(r);
                    if (in.length() > 0) in.append(',');
                    in.append(r.itemId);
                }
                p.steps.add(step);
            }
            if (in.length() > 0) {
                try (Cursor c = getReadableDatabase().rawQuery("SELECT id, state FROM items WHERE id IN (" + in + ")", null)) { while (c.moveToNext()) states.put(c.getLong(0), c.getInt(1)); }
            }
            return p;
        } catch (org.json.JSONException e) { return null; }
    }

    /** "3 of 9 done" for the topic's path, "" when it has none. Done = kept or skipped. */
    String pathProgress(String topic) {
        try (Cursor c = getReadableDatabase().rawQuery("SELECT plan FROM paths WHERE topic=? COLLATE NOCASE", new String[]{topic})) {
            if (!c.moveToFirst()) return "";
            Map<Long, Integer> states = new HashMap<>();
            PathFinder.Plan p = storedPlan(c.getString(0), states);
            if (p == null) return "made before 1.19";
            int all = 0, kept = 0;
            for (PathFinder.Step s : p.steps) for (PathFinder.Res r : s.res) { all++; Integer x = states.get(r.itemId); if (x != null && x == KEPT) kept++; }
            return kept + " of " + all + " kept";
        }
    }

    String pathJson(String topic) {
        try (Cursor c = getReadableDatabase().rawQuery("SELECT md, searches, created, source_id, plan, topic FROM paths WHERE topic=? COLLATE NOCASE", new String[]{topic})) {
            JSONObject o = new JSONObject();
            if (!c.moveToFirst()) return o.toString();
            o.put("md", c.getString(0)); o.put("created", c.getLong(2)); o.put("topic", c.getString(5));
            if (c.getLong(3) <= 0 || c.getString(4).isEmpty()) { o.put("searches", new JSONArray(c.getString(1))); return o.toString(); }
            JSONObject plan = new JSONObject(c.getString(4));
            JSONArray steps = new JSONArray();
            int all = 0, kept = 0;
            JSONArray st = plan.getJSONArray("steps");
            for (int i = 0; i < st.length(); i++) {
                JSONObject s = st.getJSONObject(i), out = new JSONObject();
                PathFinder.Step q = new PathFinder.Step(); q.name = s.optString("step"); q.search = s.optString("search");
                out.put("step", q.name); out.put("why", s.optString("why")); out.put("search", PathFinder.query(q, c.getString(5)));
                JSONArray items = new JSONArray(), ids = s.getJSONArray("items");
                for (int j = 0; j < ids.length(); j++) {
                    try (Cursor x = getReadableDatabase().rawQuery("SELECT id, title, link, state, mins, author, audio FROM items WHERE id=?", new String[]{"" + ids.getLong(j)})) {
                        if (!x.moveToFirst()) continue;
                        JSONObject it = new JSONObject();
                        it.put("id", "" + x.getLong(0)); it.put("title", x.getString(1)); it.put("link", x.getString(2)); it.put("state", x.getInt(3));
                        it.put("mins", x.getInt(4)); it.put("author", x.getString(5)); it.put("kind", FeedParser.kindOf(x.getString(2), x.getString(6)));
                        it.put("reason", x.getInt(3) == LESS ? stepLog(c.getString(5), x.getString(2)) : "");
                        items.put(it);
                        all++; if (x.getInt(3) == KEPT) kept++;
                    }
                }
                out.put("items", items);
                steps.put(out);
            }
            o.put("steps", steps); o.put("offer", plan.optJSONArray("offer") == null ? new JSONArray() : plan.getJSONArray("offer"));
            o.put("kept", kept); o.put("total", all); o.put("youtube", plan.optBoolean("youtube")); o.put("source", "" + c.getLong(3)); o.put("from", plan.optString("from"));
            getWritableDatabase().execSQL("UPDATE paths SET used=? WHERE topic=? COLLATE NOCASE", new Object[]{System.currentTimeMillis(), topic});
            return o.toString();
        } catch (Exception e) { return "{}"; }
    }

    /**
     * The next step to do of the path used most recently (a path that is finished gives way to the next one):
     * {card, slot} for the plain Feed, or {} when there is none.
     */
    String pathNextJson(int articles) {
        try (Cursor c = getReadableDatabase().rawQuery("SELECT p.topic, p.plan FROM paths p JOIN sources s ON s.id=p.source_id WHERE s.enabled=1 AND p.plan<>'' ORDER BY MAX(p.used, p.created) DESC", null)) {
            while (c.moveToNext()) {
                Map<Long, Integer> states = new HashMap<>();
                PathFinder.Plan p = storedPlan(c.getString(1), states);
                if (p == null) continue;
                int[] at = PathFinder.next(p, states);
                if (at == null) continue;
                long id = p.steps.get(at[0]).res.get(at[1]).itemId;
                try (Cursor x = getReadableDatabase().rawQuery(CARD + " WHERE i.id=?", new String[]{"" + id})) {
                    if (!x.moveToFirst()) continue;
                    JSONObject card = card(x);
                    card.put("path", c.getString(0));
                    card.put("step", "Step " + (at[0] + 1) + " of " + p.steps.size());
                    JSONObject o = new JSONObject();
                    o.put("card", card); o.put("slot", FeedMix.pathSlot(articles));
                    return o.toString();
                }
            }
        } catch (Exception e) { return "{}"; }
        return "{}";
    }

    // ---- Notes made on their own ----

    /** After a keep: the item gets notes from Gemini when the worker gets to it. */
    void wantNotes(long id) {
        getWritableDatabase().execSQL("UPDATE items SET ai_wanted=1 WHERE id=? AND ai='' AND ai_wanted=0 AND state=" + KEPT, new Object[]{id});
    }
    boolean hasAi(long id) {
        try (Cursor c = getReadableDatabase().rawQuery("SELECT 1 FROM items WHERE id=? AND ai<>''", new String[]{"" + id})) { return c.moveToFirst(); }
    }
    /** The oldest kept item still waiting for notes, or -1. */
    long nextWanted() {
        try (Cursor c = getReadableDatabase().rawQuery("SELECT id FROM items WHERE ai_wanted=1 AND state=" + KEPT + " AND ai='' ORDER BY kept_at, id LIMIT 1", null)) { return c.moveToFirst() ? c.getLong(0) : -1; }
    }
    /** 0 = nothing to do, 2 = given up (no text, a podcast, a video Gemini cannot read). */
    void setWanted(long id, int v) {
        getWritableDatabase().execSQL("UPDATE items SET ai_wanted=? WHERE id=?", new Object[]{v, id});
    }

    String itemAudio(long id) {
        try (Cursor c = getReadableDatabase().rawQuery("SELECT audio FROM items WHERE id=?", new String[]{"" + id})) { return c.moveToFirst() ? c.getString(0) : ""; }
    }

    String itemJson(long id) throws Exception {
        try (Cursor c = getReadableDatabase().rawQuery("SELECT html, full, link, excerpt, article, note, state, audio, ai FROM items WHERE id=?", new String[]{"" + id})) {
            JSONObject o = new JSONObject();
            if (c.moveToFirst()) { o.put("html", c.getString(0)); o.put("full", c.getInt(1) != 0); o.put("link", c.getString(2)); o.put("excerpt", c.getString(3)); o.put("article", c.getString(4)); o.put("note", c.getString(5)); o.put("state", c.getInt(6)); o.put("kind", FeedParser.kindOf(c.getString(2), c.getString(7))); o.put("ai", c.getString(8)); }
            return o.toString();
        }
    }

    private int count(String sql) {
        try (Cursor c = getReadableDatabase().rawQuery(sql, null)) { return c.moveToFirst() ? c.getInt(0) : 0; }
    }
    JSONObject counts() throws Exception {
        JSONObject o = new JSONObject();
        o.put("sources", count("SELECT COUNT(*) FROM sources WHERE enabled=1"));
        o.put("failed", count("SELECT COUNT(*) FROM sources WHERE enabled=1 AND last_error<>'' AND last_error NOT LIKE 'Note:%'"));
        return o;
    }

    String sourcesJson() throws Exception {
        JSONArray a = new JSONArray();
        long since = SourceStats.since(System.currentTimeMillis());
        try (Cursor c = getReadableDatabase().rawQuery("SELECT s.id, s.url, s.name, s.topic, s.custom, s.enabled, s.last_ok, s.last_error, (SELECT COUNT(*) FROM items x WHERE x.source_id=s.id), s.kind, s.query, (SELECT COUNT(*) FROM items x WHERE x.source_id=s.id AND x.fetched>=" + since + "), (SELECT COUNT(*) FROM items x WHERE x.source_id=s.id AND x.state=" + KEPT + " AND x.fetched>=" + since + "), (SELECT COUNT(*) FROM items x WHERE x.source_id=s.id AND x.state=" + KEPT + ") FROM sources s WHERE s.removed=0 ORDER BY s.id", null)) {
            while (c.moveToNext()) {
                JSONObject o = new JSONObject();
                o.put("id", "" + c.getLong(0)); o.put("url", c.getString(1)); o.put("name", c.getString(2)); o.put("topic", c.getString(3));
                o.put("custom", c.getInt(4) != 0); o.put("enabled", c.getInt(5) != 0); o.put("lastOk", c.getLong(6)); o.put("error", c.getString(7)); o.put("count", c.getInt(8)); o.put("kind", c.getString(9)); o.put("query", c.getString(10));
                o.put("stats", SourceStats.line(c.getInt(12), c.getInt(11)));
                o.put("mute", SourceStats.suggestMute(c.getInt(12), c.getInt(11), c.getInt(5) != 0) && !c.getString(9).equals("path"));
                o.put("keptAll", c.getInt(13));
                a.put(o);
            }
        }
        return a.toString();
    }
}
