package pl.stashreader;

import android.content.Context;
import android.content.SharedPreferences;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TimeZone;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Makes the meaning vectors in the background (v1.24), with the reader's own Gemini key: first the passages of each kept item
 * (one request an item), then item vectors for kept items and Feed cards (up to 100 in one request). At most
 * {@link Meaning#DAY_CALLS} requests a day, 3 seconds apart; after HTTP 429 it rests 30 minutes. Nothing is sent without a key.
 * At the end it works out, on the phone, how close each Feed card is to what you kept and swiped left (the Feed order).
 */
final class MeaningWorker {
    private MeaningWorker() {}

    private static final AtomicBoolean RUNNING = new AtomicBoolean();
    private static final Object LOCK = new Object();

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences("stash", Context.MODE_PRIVATE); }

    private static String key(Context c) { return prefs(c).getString("geminiKey", ""); }

    /** -1, or the milliseconds to wait before the next request. */
    private static long waitMs(Context c) {
        synchronized (LOCK) {
            SharedPreferences p = prefs(c);
            String today = AutoNotes.day(System.currentTimeMillis(), TimeZone.getDefault());
            int calls = today.equals(p.getString("vecDay", "")) ? p.getInt("vecCalls", 0) : 0;
            return Meaning.waitMs(calls, p.getLong("vecLast", 0), p.getLong("vecPause", 0), System.currentTimeMillis());
        }
    }

    private static void counted(Context c) {
        synchronized (LOCK) {
            SharedPreferences p = prefs(c);
            String today = AutoNotes.day(System.currentTimeMillis(), TimeZone.getDefault());
            int calls = today.equals(p.getString("vecDay", "")) ? p.getInt("vecCalls", 0) : 0;
            p.edit().putString("vecDay", today).putInt("vecCalls", calls + 1).putLong("vecLast", System.currentTimeMillis()).apply();
        }
    }

    private static List<byte[]> embed(Context c, List<String> texts) throws Exception {
        try { return Meaning.embed(key(c), texts, Refresher.AGENT); }
        catch (Gemini.Limit e) { prefs(c).edit().putLong("vecPause", System.currentTimeMillis() + Meaning.PAUSE_MS).apply(); throw e; }
        finally { counted(c); }
    }

    private static final Map<String, byte[]> QUESTIONS = new LinkedHashMap<String, byte[]>(16, 0.75f, true) {
        @Override protected boolean removeEldestEntry(Map.Entry<String, byte[]> e) { return size() > 40; }
    };

    /** The vector of a question (remembered for the last 40), or null without a key or network. Typed by the reader: not held back by the budget. */
    static byte[] question(Context c, String q) {
        String k = q == null ? "" : q.trim();
        if (k.isEmpty() || key(c).isEmpty()) return null;
        synchronized (QUESTIONS) { if (QUESTIONS.containsKey(k)) return QUESTIONS.get(k); }
        try {
            List<String> t = new ArrayList<>();
            t.add(Meaning.query(k));
            byte[] v = embed(c, t).get(0);
            synchronized (QUESTIONS) { QUESTIONS.put(k, v); }
            return v;
        } catch (Exception e) { return null; }
    }

    /** Starts the worker if it is not running; it ends when nothing is waiting, the day's budget is used, or there is no key. */
    static void kick(Context ctx) {
        final Context c = ctx.getApplicationContext();
        if (key(c).isEmpty()) return;
        if (!RUNNING.compareAndSet(false, true)) return;
        new Thread(() -> {
            try { loop(c); } catch (Throwable ignored) { }
            finally {
                try { near(c); } catch (Throwable ignored) { }
                RUNNING.set(false);
            }
        }, "meaning").start();
    }

    private static void loop(Context c) throws InterruptedException {
        Db db = Db.get(c);
        for (int rounds = 0; rounds < 500; rounds++) {
            if (key(c).isEmpty()) return;
            long wait = waitMs(c);
            if (wait < 0) return;
            if (wait > 0) { Thread.sleep(Math.min(wait, Meaning.GAP_MS)); continue; }
            db.flushIndexNow();
            long id = db.nextForPassages();
            try {
                if (id >= 0) passages(c, db, id);
                else {
                    List<String[]> items = db.itemsForVectors(Meaning.BATCH);
                    if (items.isEmpty()) return;
                    List<Long> ids = new ArrayList<>();
                    List<String> texts = new ArrayList<>();
                    for (String[] it : items) { ids.add(Long.parseLong(it[0])); texts.add(it[1]); }
                    db.saveItemVectors(ids, embed(c, texts));
                }
            }
            catch (Gemini.Limit e) { return; } // rests 30 minutes; the next start or keep tries again
            catch (java.io.IOException e) { return; } // no network
            catch (Gemini.GeminiException e) {
                if (id < 0) return; // a bad key or a changed API: not worth trying again and again
                db.savePassageVectors(id, new ArrayList<Long>(), new ArrayList<byte[]>()); // this item only
            }
            catch (Exception e) { return; }
        }
    }

    /** The Feed order's closeness numbers, worked out on the phone (no request) when anything they depend on changed. */
    private static void near(Context c) {
        Db db = Db.get(c);
        String sig = db.nearSignature();
        if (sig.equals(prefs(c).getString("vecNear", ""))) return;
        db.updateNear();
        prefs(c).edit().putString("vecNear", sig).apply();
    }

    private static void passages(Context c, Db db, long id) throws Exception {
        List<String[]> ps = db.passagesOf(id);
        String title = ps.get(0)[0];
        List<String[]> rest = ps.subList(1, ps.size());
        List<Long> docids = Meaning.choose(rest);
        if (docids.isEmpty()) { db.savePassageVectors(id, docids, new ArrayList<byte[]>()); return; }
        Map<Long, String> text = new java.util.HashMap<>();
        for (String[] p : rest) text.put(Long.parseLong(p[0]), p[2]);
        List<String> texts = new ArrayList<>();
        for (long d : docids) texts.add(Meaning.doc(title, text.get(d)));
        db.savePassageVectors(id, docids, embed(c, texts));
    }
}
