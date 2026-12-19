package pl.stashreader;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Search by meaning (v1.24): Gemini's embedding model turns a text into 768 numbers, and texts that say the same thing in other
 * words, or in another language, get numbers that point the same way. No Android imports; {@link MeaningWorker} decides when.
 *
 * Three uses, each with a threshold measured on 2026-12-19 with gemini-embedding-2 at 768 numbers (18 labelled pairs, 6 questions):
 *   same story in other words 0.928 to 0.963, same topic but another story 0.757 to 0.843, unrelated 0.674 to 0.804;
 *   a question and the passage that answers it 0.721 to 0.824 (also in Polish), the best wrong passage at most 0.585.
 * So: STORY = 0.90 folds two Feed cards into one story, LIKE = 0.84 says "you kept something like this", PASSAGE = 0.65 lets
 * a passage join the keyword hits of Ask My Stash.
 */
final class Meaning {
    private Meaning() {}

    static final String MODEL = "gemini-embedding-2";
    static final String ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models/" + MODEL + ":batchEmbedContents";
    static final int DIM = 768;
    /** Texts in one request; one kept item's passages go in one request. */
    static final int BATCH = 100;
    static final double STORY = 0.90, LIKE = 0.84, PASSAGE = 0.65;
    /** Characters of one text sent at most (the model reads up to 8,192 tokens; a passage is at most 900 characters). */
    static final int MAX_CHARS = 2000;

    /** A passage of a kept item, in the document form Google gives for search. */
    static String doc(String title, String text) {
        String t = title == null || title.trim().isEmpty() ? "none" : title.trim();
        return "title: " + t + " | text: " + cut(text);
    }

    /** A question, in the query form Google gives for search. */
    static String query(String q) { return "task: search result | query: " + cut(q); }

    /** An item as a whole (title and the start of its text), for comparing items with each other. */
    static String item(String title, String text) {
        String a = title == null ? "" : title.trim(), b = text == null ? "" : text.trim();
        if (b.length() > 600) b = b.substring(0, 600);
        return "task: sentence similarity | query: " + cut(b.isEmpty() ? a : a + ". " + b);
    }

    private static String cut(String s) {
        String t = s == null ? "" : s.trim().replaceAll("\\s+", " ");
        return t.length() > MAX_CHARS ? t.substring(0, MAX_CHARS) : t;
    }

    static String request(List<String> texts) {
        StringBuilder b = new StringBuilder("{\"requests\":[");
        for (int i = 0; i < texts.size(); i++) {
            if (i > 0) b.append(',');
            b.append("{\"model\":\"models/").append(MODEL).append("\",\"content\":{\"parts\":[{\"text\":\"").append(Gemini.esc(texts.get(i)))
             .append("\"}]},\"outputDimensionality\":").append(DIM).append('}');
        }
        return b.append("]}").toString();
    }

    /** The vectors of a batchEmbedContents answer, in request order. Gemini.Limit for HTTP 429, GeminiException for any other failure. */
    static List<float[]> parse(int code, String body, int expected) throws Gemini.GeminiException {
        Object root;
        try { root = Json.parse(body == null ? "" : body); } catch (RuntimeException e) { root = null; }
        Map<String, Object> o = Json.obj(root);
        if (code != 200 || (o != null && o.get("error") != null)) {
            Map<String, Object> e = o == null ? null : Json.obj(o.get("error"));
            String msg = Gemini.errorMessage(code, body);
            if (code == 404) msg = "Gemini does not know the model " + MODEL + "; the app needs an update";
            if (code == 429 || Json.str(e, "status").equals("RESOURCE_EXHAUSTED")) throw new Gemini.Limit(msg);
            throw new Gemini.GeminiException(msg);
        }
        List<Object> es = o == null ? null : Json.list(o.get("embeddings"));
        if (es == null || es.size() != expected) throw new Gemini.GeminiException("Gemini's embeddings could not be read");
        List<float[]> out = new ArrayList<>();
        for (Object x : es) {
            List<Object> vs = Json.list(Json.obj(x) == null ? null : Json.obj(x).get("values"));
            if (vs == null || vs.isEmpty()) throw new Gemini.GeminiException("Gemini returned an empty embedding");
            float[] v = new float[vs.size()];
            for (int i = 0; i < v.length; i++) v[i] = vs.get(i) instanceof Number ? ((Number) vs.get(i)).floatValue() : 0f;
            out.add(v);
        }
        return out;
    }

    /** One byte per number (after scaling to length 1): 768 bytes a vector. The cosine survives to about 2 decimals. */
    static byte[] pack(float[] v) {
        double n = 0;
        for (float x : v) n += (double) x * x;
        n = Math.sqrt(n);
        byte[] b = new byte[v.length];
        if (n == 0) return b;
        for (int i = 0; i < v.length; i++) b[i] = (byte) Math.max(-127, Math.min(127, Math.round(v[i] / n * 127)));
        return b;
    }

    /** Cosine of two packed vectors, -1 to 1; 0 when either is empty or they differ in length. */
    static double cos(byte[] a, byte[] b) {
        if (a == null || b == null || a.length != b.length || a.length == 0) return 0;
        long ab = 0, aa = 0, bb = 0;
        for (int i = 0; i < a.length; i++) { ab += a[i] * b[i]; aa += a[i] * a[i]; bb += b[i] * b[i]; }
        return aa == 0 || bb == 0 ? 0 : ab / Math.sqrt((double) aa * bb);
    }

    /** The mean direction of several packed vectors (an item from its passages); null when there are none. */
    static byte[] mean(List<byte[]> vs) {
        if (vs == null || vs.isEmpty()) return null;
        float[] s = new float[vs.get(0).length];
        for (byte[] v : vs) if (v.length == s.length) for (int i = 0; i < s.length; i++) s[i] += v[i];
        return pack(s);
    }

    static final class Hit {
        final long id; final double score;
        Hit(long id, double score) { this.id = id; this.score = score; }
    }

    /** The ids whose vectors are at least min from q, best first, at most limit. */
    static List<Hit> nearest(byte[] q, Map<Long, byte[]> vs, double min, int limit) {
        List<Hit> out = new ArrayList<>();
        if (q == null) return out;
        for (Map.Entry<Long, byte[]> e : vs.entrySet()) {
            double s = cos(q, e.getValue());
            if (s >= min) out.add(new Hit(e.getKey(), s));
        }
        Collections.sort(out, new Comparator<Hit>() {
            @Override public int compare(Hit a, Hit b) { return a.score != b.score ? Double.compare(b.score, a.score) : Long.compare(a.id, b.id); }
        });
        return out.size() > limit ? new ArrayList<>(out.subList(0, limit)) : out;
    }

    /**
     * Ask My Stash with both searches: keyword passages (already ranked) and meaning passages (docid, best first) merged by
     * reciprocal rank (1 / (60 + rank) from each list). At most PER_ITEM passages of one item, at most limit in all.
     * Returns {docid or -1, 1 when it came only from the meaning search} in order; a keyword passage keeps its position in kw.
     */
    static List<long[]> fuse(List<Long> kwDocids, List<Long> meaningDocids, Map<Long, Long> itemOf, int limit) {
        Map<Long, Double> score = new LinkedHashMap<>();
        for (int r = 0; r < kwDocids.size(); r++) score.merge(kwDocids.get(r), 1.0 / (60 + r), Double::sum);
        for (int r = 0; r < meaningDocids.size(); r++) score.merge(meaningDocids.get(r), 1.0 / (60 + r), Double::sum);
        List<Long> ids = new ArrayList<>(score.keySet());
        final Map<Long, Double> s = score;
        Collections.sort(ids, new Comparator<Long>() {
            @Override public int compare(Long a, Long b) { int c = Double.compare(s.get(b), s.get(a)); return c != 0 ? c : Long.compare(a, b); }
        });
        List<long[]> out = new ArrayList<>();
        Map<Long, Integer> per = new HashMap<>();
        for (long d : ids) {
            if (out.size() >= limit) break;
            Long item = itemOf.get(d);
            long it = item == null ? d / 1000 : item;
            int c = per.containsKey(it) ? per.get(it) : 0;
            if (c >= Passages.PER_ITEM) continue;
            per.put(it, c + 1);
            out.add(new long[]{d, kwDocids.contains(d) ? 0 : 1});
        }
        return out;
    }

    /**
     * Which passages of a kept item get vectors: highlights and your notes first, then AI notes, then the article, at most BATCH.
     * passages: {docid, kind}. Returns the docids in that order.
     */
    static List<Long> choose(List<String[]> passages) {
        List<Long> out = new ArrayList<>();
        String[][] order = {{"hl", "note"}, {"ai"}, {"text"}};
        for (String[] kinds : order) for (String[] p : passages) {
            if (out.size() >= BATCH) return out;
            for (String k : kinds) if (k.equals(p[1])) out.add(Long.parseLong(p[0]));
        }
        return out;
    }

    /**
     * "Builds on" from both: the best meaning hit at LIKE or above comes first (it says the most), then the word hits, then the
     * other meaning hits; no id twice, at most limit.
     */
    static List<Long> mergeRelated(List<Long> words, List<Hit> meaning, int limit) {
        List<Long> out = new ArrayList<>();
        if (!meaning.isEmpty()) out.add(meaning.get(0).id);
        for (long w : words) if (!out.contains(w)) out.add(w);
        for (Hit h : meaning) if (!out.contains(h.id)) out.add(h.id);
        return out.size() > limit ? new ArrayList<>(out.subList(0, limit)) : out;
    }

    /** Daily budget: at most DAY_CALLS requests a day, GAP_MS between them, and a pause of PAUSE_MS after Gemini says 429. */
    static final int DAY_CALLS = 200;
    static final long GAP_MS = 3000, PAUSE_MS = 30 * 60 * 1000L;

    /** -1: nothing more for now; otherwise the milliseconds to wait (0 = now). calls: today's count; last: the last request; pauseUntil: after a 429. */
    static long waitMs(int calls, long last, long pauseUntil, long now) {
        if (calls >= DAY_CALLS) return -1;
        if (pauseUntil > now) return -1;
        return Math.max(0, last + GAP_MS - now);
    }

    /** Sends texts (at most BATCH) and returns one packed vector per text. The key goes in a header, never in the address. */
    static List<byte[]> embed(String key, List<String> texts, String agent) throws IOException, Gemini.GeminiException {
        HttpURLConnection h = (HttpURLConnection) new URL(ENDPOINT).openConnection();
        try {
            h.setConnectTimeout(15000); h.setReadTimeout(60000);
            h.setRequestMethod("POST"); h.setDoOutput(true);
            h.setRequestProperty("User-Agent", agent);
            h.setRequestProperty("Content-Type", "application/json");
            h.setRequestProperty(Gemini.KEY_HEADER, key);
            try (OutputStream out = h.getOutputStream()) { out.write(request(texts).getBytes(StandardCharsets.UTF_8)); }
            int code = h.getResponseCode();
            InputStream in = code >= 400 ? h.getErrorStream() : h.getInputStream();
            ByteArrayOutputStream buf = new ByteArrayOutputStream();
            if (in != null) {
                try (InputStream i = in) {
                    byte[] b = new byte[16384];
                    for (int n; (n = i.read(b)) > 0; ) { buf.write(b, 0, n); if (buf.size() > 8000000) throw new IOException("Gemini's answer is too large"); }
                }
            }
            List<byte[]> out = new ArrayList<>();
            for (float[] v : parse(code, new String(buf.toByteArray(), StandardCharsets.UTF_8), texts.size())) out.add(pack(v));
            return out;
        } finally { h.disconnect(); }
    }
}
