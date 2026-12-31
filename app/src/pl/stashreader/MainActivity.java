package pl.stashreader;

import android.app.Activity;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.MotionEvent;
import android.view.ScaleGestureDetector;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.FrameLayout;
import org.json.JSONObject;

public class MainActivity extends Activity {
    static final String VERSION = Refresher.VERSION;
    private static final int DARK = Color.rgb(27, 42, 65), LIGHT = Color.rgb(246, 244, 239);
    private WebView web;
    private CardBridge cards;
    private FrameLayout root;
    private Db db;
    private android.content.SharedPreferences prefs;
    private static final int DEFAULT_HOURS = 6;
    private volatile String addState = "";
    private final java.util.concurrent.ExecutorService gemExec = java.util.concurrent.Executors.newSingleThreadExecutor();
    private final java.util.concurrent.ConcurrentHashMap<String, String> gemResults = new java.util.concurrent.ConcurrentHashMap<>();

    private interface Job { String run() throws Exception; }

    /** Runs one Gemini job at a time in the background; the result is read later with geminiResult(). */
    private void gem(final String key, final Job job) {
        gemResults.remove(key);
        gemExec.execute(() -> {
            String out;
            try { out = "ok:" + job.run(); }
            catch (Gemini.GeminiException e) { out = "err:" + e.getMessage(); }
            catch (java.net.UnknownHostException e) { out = "err:No network, so Gemini could not be reached."; }
            catch (java.net.SocketTimeoutException e) { out = "err:Gemini took too long to answer."; }
            catch (Exception e) { out = "err:" + e.getMessage(); }
            gemResults.put(key, out);
        });
    }

    private String apiKey() throws Gemini.GeminiException {
        String k = prefs.getString("geminiKey", "");
        if (k.isEmpty()) throw new Gemini.GeminiException("Add your Gemini key in Sources first.");
        return k;
    }
    private final java.util.concurrent.ConcurrentHashMap<String, String> pages = new java.util.concurrent.ConcurrentHashMap<>();

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        db = Db.get(this);
        prefs = getSharedPreferences("stash", MODE_PRIVATE);
        RefreshJob.schedule(this, prefs.getInt("refreshHours", DEFAULT_HOURS));
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setBlockNetworkLoads(true);
        s.setTextZoom(prefs.getInt("textZoom", 100));
        web.addJavascriptInterface(new Bridge(), "Android");
        cards = new CardBridge(this, web, b);
        web.addJavascriptInterface(cards, "Cards");
        setUpPinch();
        // A WebView ignores its own padding, so the system-bar insets go on a parent layout.
        root = new FrameLayout(this);
        root.addView(web, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        if (Build.VERSION.SDK_INT >= 30) {
            root.setOnApplyWindowInsetsListener((View v, WindowInsets i) -> {
                android.graphics.Insets p = i.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.ime() | WindowInsets.Type.displayCutout());
                v.setPadding(p.left, p.top, p.right, p.bottom);
                return WindowInsets.CONSUMED;
            });
        } else {
            root.setFitsSystemWindows(true);
        }
        setContentView(root);
        applyTheme();
        new Thread(() -> { // the note for last week, once, on the first start of a new week
            String[] w = db.writeWeekNote(System.currentTimeMillis());
            if (w != null && Exporter.enabled(this)) Exporter.writeText(this, w[0], w[1]);
        }).start();
        web.loadUrl("file:///android_asset/index.html");
        refreshInBackground();
        NoteWorker.kick(this); // notes still waiting from an earlier start
        MeaningWorker.kick(this); // vectors still waiting from an earlier start
        handleShare(getIntent());
        // the first start with the automatic folder writes the notes of everything already kept
        if (Exporter.auto(this) && !prefs.getBoolean("autoExported", false)) {
            prefs.edit().putBoolean("autoExported", true).apply();
            new Thread(() -> Exporter.writeAll(MainActivity.this, db), "export-first").start();
        }
    }

    @Override protected void onSaveInstanceState(Bundle b) { super.onSaveInstanceState(b); cards.save(b); }

    private ScaleGestureDetector pinch;
    private int pinchStart, pinchZoom;

    /**
     * Two fingers apart or together change the text size, like A-/A+ (70 to 170%, in steps of 10). The WebView still gets
     * every touch (scrolling, links, selection; the Feed swipe ignores two fingers), and the page itself never zooms
     * (user-scalable=no). The line at the top stays in view; the size is saved when the fingers are lifted.
     */
    @SuppressWarnings("ClickableViewAccessibility")
    private void setUpPinch() {
        pinch = new ScaleGestureDetector(this, new ScaleGestureDetector.SimpleOnScaleGestureListener() {
            private float total = 1f;
            @Override public boolean onScaleBegin(ScaleGestureDetector d) {
                total = 1f;
                pinchStart = pinchZoom = web.getSettings().getTextZoom();
                web.evaluateJavascript("window.keepPlace&&keepPlace()", null);
                return true;
            }
            @Override public boolean onScale(ScaleGestureDetector d) {
                total *= d.getScaleFactor();
                int z = Pinch.zoomFor(pinchStart, total);
                if (z != pinchZoom) {
                    pinchZoom = z;
                    web.getSettings().setTextZoom(z);
                    web.evaluateJavascript("window.backToPlace&&backToPlace()", null);
                }
                return true;
            }
            @Override public void onScaleEnd(ScaleGestureDetector d) {
                if (pinchZoom == pinchStart) return;
                prefs.edit().putInt("textZoom", pinchZoom).apply();
                web.evaluateJavascript("window.zoomShow&&zoomShow(" + pinchZoom + ")", null);
            }
        });
        pinch.setQuickScaleEnabled(false); // a double tap and drag stays a text selection
        web.setOnTouchListener((View v, MotionEvent e) -> { pinch.onTouchEvent(e); return false; });
    }

    private volatile boolean backOpen = false;
    /** The page over the reader, or an open note, takes the Back button first. */
    @SuppressWarnings("deprecation")
    @Override public void onBackPressed() {
        if (backOpen) web.evaluateJavascript("window.pageBack&&pageBack()", null);
        else super.onBackPressed();
    }

    private void sendToSpeaker(String action, long id) {
        Intent i = new Intent(this, Speaker.class).setAction(action);
        if (id >= 0) i.putExtra("id", id);
        try { startForegroundService(i); }
        catch (RuntimeException e) { runOnUiThread(() -> android.widget.Toast.makeText(MainActivity.this, "Listening could not start: " + e.getMessage(), android.widget.Toast.LENGTH_LONG).show()); }
    }

    /** From Android 13 the media notification (pause, next) needs this permission; reading aloud works without it. Asked once. */
    private void askNotificationPermission() {
        if (Build.VERSION.SDK_INT < 33 || prefs.getBoolean("askedNotif", false)) return;
        if (checkSelfPermission("android.permission.POST_NOTIFICATIONS") == android.content.pm.PackageManager.PERMISSION_GRANTED) return;
        prefs.edit().putBoolean("askedNotif", true).apply();
        runOnUiThread(() -> requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, 52));
    }

    @Override protected void onNewIntent(Intent in) {
        super.onNewIntent(in);
        setIntent(in);
        handleShare(in);
    }

    /** A link shared from another app goes straight into the Stash. The title comes from the share, else from the page. */
    private void handleShare(Intent in) {
        if (in == null || !Intent.ACTION_SEND.equals(in.getAction()) || in.getBooleanExtra("handled", false)) return;
        in.putExtra("handled", true);
        final String text = in.getStringExtra(Intent.EXTRA_TEXT);
        final String url = Share.extractUrl(text);
        if (url.isEmpty()) { android.widget.Toast.makeText(this, "No web address found in what you shared", android.widget.Toast.LENGTH_LONG).show(); return; }
        final String given = Share.titleFor(in.getStringExtra(Intent.EXTRA_SUBJECT), text, url);
        new Thread(() -> {
            String title = given;
            if (title.isEmpty()) {
                try { title = PageWatch.meta(Refresher.fetchPage(url)).title; } catch (Exception ignored) { }
                if (title == null || title.isEmpty()) title = Share.hostOf(url);
            }
            final long id = db.addShared(url, title);
            runOnUiThread(() -> {
                android.widget.Toast.makeText(MainActivity.this, id < 0 ? "That link could not be saved" : "Saved to Stash", android.widget.Toast.LENGTH_SHORT).show();
                if (id >= 0) web.evaluateJavascript("window.sharedSaved&&sharedSaved()", null);
            });
            if (id >= 0) { sync(id); NoteWorker.kept(MainActivity.this, id); }
        }, "share").start();
    }

    private boolean dark() {
        return (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
    }

    @SuppressWarnings("deprecation")
    private void applyTheme() {
        int bg = dark() ? DARK : LIGHT;
        root.setBackgroundColor(bg);
        web.setBackgroundColor(bg);
        getWindow().setStatusBarColor(bg);
        getWindow().setNavigationBarColor(bg);
        if (Build.VERSION.SDK_INT >= 30) {
            int light = android.view.WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            getWindow().getInsetsController().setSystemBarsAppearance(dark() ? 0 : light, light);
        } else {
            int f = dark() ? 0 : View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | (Build.VERSION.SDK_INT >= 26 ? View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR : 0);
            getWindow().getDecorView().setSystemUiVisibility(f);
        }
    }

    @Override public void onConfigurationChanged(Configuration c) {
        super.onConfigurationChanged(c);
        applyTheme();
        web.evaluateJavascript("window.setTheme&&setTheme(" + dark() + ")", null);
    }

    /** The last swipe, still open to Undo. */
    private final Swipes swipes = new Swipes(new Swipes.Store() {
        @Override public java.util.List<Long> mark(java.util.List<Long> ids, boolean keep) { return db.mark(ids, keep); }
        @Override public void restore(long id) { db.restore(id); }
        @Override public void export(long id) { sync(id); NoteWorker.kept(MainActivity.this, id); } // the swipe is final: notes may be made now
        @Override public void dropText(long id) { db.dropText(id); }
        @Override public void surpriseLess(long id) { db.surpriseLess(id); }
    });

    /** Leaving the app ends the Undo window, so a swipe is never left half done. */
    @Override protected void onPause() {
        swipes.commit();
        web.evaluateJavascript("window.swipeEnd&&swipeEnd()", null);
        super.onPause();
    }

    private static final int PICK_FOLDER = 41;

    /** Rewrites the item's note file when an export folder is set. */
    private void sync(final long id) {
        if (id < 0 || !Exporter.enabled(this)) return;
        new Thread(() -> {
            String e = Exporter.write(MainActivity.this, db, id);
            if (!e.isEmpty()) runOnUiThread(() -> web.evaluateJavascript("window.exportMsg&&exportMsg(" + JSONObject.quote(e) + ")", null));
        }, "export-one").start();
    }

    @Override protected void onActivityResult(int req, int res, Intent data) {
        super.onActivityResult(req, res, data);
        if (cards.result(req, res, data)) return;
        if (req != PICK_FOLDER || res != RESULT_OK || data == null || data.getData() == null) return;
        Uri tree = data.getData();
        try {
            getContentResolver().takePersistableUriPermission(tree, Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
            prefs.edit().putString(Exporter.PREF, tree.toString()).putBoolean(Exporter.OFF, false).apply();
            web.evaluateJavascript("window.folderChosen&&folderChosen()", null);
        } catch (RuntimeException e) {
            web.evaluateJavascript("window.exportMsg&&exportMsg('The folder could not be kept: ' + " + JSONObject.quote(String.valueOf(e.getMessage())) + ")", null);
        }
    }

    private void refreshInBackground() {
        new Thread(() -> {
            Refresher.all(MainActivity.this);
            // when everything failed (no network yet at start-up), try once more after a pause
            try {
                JSONObject c = db.counts();
                if (c.optInt("sources") > 0 && c.optInt("failed") >= c.optInt("sources")) {
                    Thread.sleep(10000);
                    Refresher.all(MainActivity.this);
                }
            } catch (Exception ignored) { }
        }, "refresh").start();
    }

    class Bridge {
        @JavascriptInterface public String version() { return VERSION; }
        @JavascriptInterface public boolean dark() { return MainActivity.this.dark(); }
        @JavascriptInterface public String status() {
            try {
                JSONObject o = db.counts();
                o.put("refreshing", Refresher.busy());
                return o.toString();
            } catch (Exception e) { return "{\"refreshing\":false}"; }
        }
        @JavascriptInterface public String feed() { try { return db.feedJson(); } catch (Exception e) { return "[]"; } }
        /** The Feed with the reader's filters: type "", article, video or audio; sort "newest" or anything else for best match. */
        @JavascriptInterface public String feedFiltered(String type, String topic, String source, String query, String sort, int maxMins) {
            try {
                FeedFilter.Filters f = new FeedFilter.Filters();
                f.type = type == null ? "" : type; f.topic = topic == null ? "" : topic; f.query = query == null ? "" : query;
                try { f.source = Long.parseLong(source); } catch (RuntimeException e) { f.source = 0; }
                f.newest = "newest".equals(sort);
                f.maxMins = maxMins;
                return db.feedJson(f);
            } catch (Exception e) { return "[]"; }
        }
        /** The subject whose cards are studied, and the words a text about it has: such texts rise in the Feed. */
        @JavascriptInterface public void setStudy(String subject, String words) { prefs.edit().putString(Db.STUDY, subject).putString(Db.STUDY_WORDS, words).apply(); }
        @JavascriptInterface public String kept() { try { return db.keptJson(); } catch (Exception e) { return "[]"; } }
        @JavascriptInterface public String item(String id) { try { return db.itemJson(Long.parseLong(id)); } catch (Exception e) { return "{}"; } }
        @JavascriptInterface public void keep(String id) { long i = Long.parseLong(id); db.setState(i, Db.KEPT); sync(i); NoteWorker.kept(MainActivity.this, i); }
        /** A swipe on a Feed card: right keeps it, left asks for less. ids is the card and its "+N sources" copies, comma separated. */
        @JavascriptInterface public void swipe(String ids, boolean keep, String surpriseId) {
            java.util.List<Long> surprise = Swipes.parse(surpriseId);
            swipes.swipe(Swipes.parse(ids), keep, surprise.isEmpty() ? 0 : surprise.get(0));
        }
        @JavascriptInterface public void swipeUndo() { swipes.undo(); }
        @JavascriptInterface public void swipeCommit() { swipes.commit(); }
        /** Feed cards that were on screen for a moment (quiet signal; the ids come from the page). */
        @JavascriptInterface public void seen(String ids) { db.markSeen(Swipes.parse(ids)); }
        /** An opened article stayed open for half a minute (quiet signal). */
        @JavascriptInterface public void opened(String id) { try { db.markOpened(Long.parseLong(id)); } catch (NumberFormatException ignored) { } }
        @JavascriptInterface public String highlights(String id) { try { return db.highlightsJson(Long.parseLong(id)); } catch (Exception e) { return "[]"; } }
        /** Adds a highlight (this keeps the item) and returns true when something was stored. */
        @JavascriptInterface public boolean addHighlight(String id, String text) { boolean ok = db.addHighlight(Long.parseLong(id), text); if (ok) { sync(Long.parseLong(id)); NoteWorker.kept(MainActivity.this, Long.parseLong(id)); } return ok; }
        @JavascriptInterface public void setHighlightNote(String hid, String note) { long h = Long.parseLong(hid); db.setHighlightNote(h, note); sync(db.highlightItem(h)); }
        @JavascriptInterface public void removeHighlight(String hid) { long h = Long.parseLong(hid); long item = db.highlightItem(h); db.removeHighlight(h); sync(item); }
        @JavascriptInterface public void setNote(String id, String note) { db.setNote(Long.parseLong(id), note); sync(Long.parseLong(id)); }
        @JavascriptInterface public void share(String id) {
            final String md = Exporter.markdown(db, Long.parseLong(id));
            if (md == null) return;
            final MarkdownExport.Note n = db.noteFor(Long.parseLong(id));
            runOnUiThread(() -> {
                Intent i = new Intent(Intent.ACTION_SEND).setType("text/markdown").putExtra(Intent.EXTRA_TEXT, md).putExtra(Intent.EXTRA_SUBJECT, n.title).putExtra(Intent.EXTRA_TITLE, n.title);
                startActivity(Intent.createChooser(i, "Share note"));
            });
        }
        @JavascriptInterface public String exportFolder() { return Exporter.folderName(MainActivity.this); }
        @JavascriptInterface public void chooseFolder() {
            runOnUiThread(() -> {
                Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION | Intent.FLAG_GRANT_PREFIX_URI_PERMISSION);
                try { startActivityForResult(i, PICK_FOLDER); } catch (RuntimeException e) { web.evaluateJavascript("window.exportMsg&&exportMsg('This phone has no folder picker.')", null); }
            });
        }
        @JavascriptInterface public void clearFolder() { prefs.edit().remove(Exporter.PREF).putBoolean(Exporter.OFF, true).apply(); }
        @JavascriptInterface public boolean autoFolderAvailable() { return Exporter.autoAvailable(); }
        @JavascriptInterface public void useAutoFolder() { prefs.edit().remove(Exporter.PREF).putBoolean(Exporter.OFF, false).apply(); }
        /** Writes every kept item to the folder; the answer comes back through exportMsg(). */
        @JavascriptInterface public void exportAll() {
            new Thread(() -> {
                String m = Exporter.writeAll(MainActivity.this, db);
                runOnUiThread(() -> web.evaluateJavascript("window.exportMsg&&exportMsg(" + JSONObject.quote(m) + ")", null));
            }, "export-all").start();
        }
        @JavascriptInterface public String topics() { try { return db.topicsJson(); } catch (Exception e) { return "[]"; } }
        @JavascriptInterface public boolean addTopic(String phrase) { return db.addTopic(phrase); }
        @JavascriptInterface public void setTopicWeight(String id, int w) { db.setTopicWeight(Long.parseLong(id), w); }
        @JavascriptInterface public void removeTopic(String id) { db.removeTopic(Long.parseLong(id)); }
        @JavascriptInterface public int refreshHours() { return prefs.getInt("refreshHours", DEFAULT_HOURS); }
        @JavascriptInterface public void setRefreshHours(int h) {
            prefs.edit().putInt("refreshHours", h).apply();
            RefreshJob.schedule(MainActivity.this, h);
        }
        @JavascriptInterface public void unkeep(String id) { db.setState(Long.parseLong(id), Db.NEW); }
        @JavascriptInterface public String sources() { try { return db.sourcesJson(); } catch (Exception e) { return "[]"; } }
        @JavascriptInterface public void refresh() { refreshInBackground(); }
        @JavascriptInterface public String addSource(String input) {
            if ("pending".equals(addState)) return "Still checking the last address";
            addState = "pending";
            new Thread(() -> {
                String m;
                try { m = Discoverer.add(MainActivity.this, input); } catch (Throwable t) { m = "Unexpected problem: " + t; }
                addState = "done:" + m;
            }, "add-source").start();
            return "";
        }
        /** "" when idle, "pending" while working, "done:" plus a message (empty on success; "+" and a note when added but not answering yet) once, then idle again. */
        @JavascriptInterface public String addStatus() {
            String v = addState;
            if (v.startsWith("done:")) addState = "";
            return v;
        }
        /** Adds a search on an open API (kind: arxiv, hn, hf, reddit, github, s2, openalex). Returns "" or a message. */
        @JavascriptInterface public String addQuerySource(String kind, String query) {
            if (!QuerySource.valid(kind)) return "Choose where to search";
            String q = QuerySource.clean(query);
            if (q.isEmpty() && QuerySource.needsQuery(kind)) return "Type what to search for";
            if (QuerySource.watches(kind)) {
                q = FeedDiscovery.normalizeInput(q);
                if (q.isEmpty()) return "That is not a web address. Try something like example.org/blog";
            }
            if (q.length() > 200) return "Keep it under 200 characters";
            final long id = db.addQuerySource(kind, q, "");
            if (id == -1) return "That search is already in the list";
            new Thread(() -> Refresher.single(MainActivity.this, id), "add-search").start();
            return "";
        }
        @JavascriptInterface public String queryKinds() {
            StringBuilder b = new StringBuilder("[");
            boolean first = true;
            for (int i = 0; i < QuerySource.KINDS.length; i++) {
                String k = QuerySource.KINDS[i];
                if (k.equals(QuerySource.RECS)) continue; // added by the app, not by hand
                if (k.equals(QuerySource.HN) || k.equals(QuerySource.GITHUB)) continue; // news, not something to learn from (1.28)
                if (!first) b.append(',');
                first = false;
                b.append("{\"kind\":\"").append(k).append("\",\"label\":\"").append(QuerySource.label(k)).append("\",\"needsQuery\":").append(QuerySource.needsQuery(k)).append('}');
            }
            return b.append(']').toString();
        }
        @JavascriptInterface public void fetchPage(String id) {
            final String key = id;
            pages.remove(key);
            new Thread(() -> {
                try { pages.put(key, "ok:" + Refresher.fetchPage(db.itemLink(Long.parseLong(key)))); }
                catch (Throwable t) { pages.put(key, "err:" + (t instanceof java.io.IOException ? t.getMessage() : "Unexpected problem: " + t)); }
            }, "fetch-page").start();
        }
        /** "" while loading, else "ok:" plus the page HTML or "err:" plus a message. */
        @JavascriptInterface public String pageResult(String id) { String v = pages.remove(id); return v == null ? "" : v; }
        /** Loads any web address for the page view; the answer is read with pageResult(address). */
        @JavascriptInterface public void fetchUrl(final String url) {
            if (url == null) return;
            pages.remove(url);
            new Thread(() -> {
                if (!Sanitizer.isHttp(url)) { pages.put(url, "err:That is not a web address"); return; }
                try { pages.put(url, "ok:" + Refresher.fetchPage(url)); }
                catch (Throwable t) { pages.put(url, "err:" + (t instanceof java.io.IOException ? t.getMessage() : "Unexpected problem: " + t)); }
            }, "fetch-url").start();
        }
        /** Cleans HTML from the page view before the page shows it. */
        @JavascriptInterface public String cleanHtml(String html) { return Sanitizer.clean(html == null ? "" : html, 400000); }
        /** Keeps a page opened inside Stash as an item with its reader text. Returns the item id, or "" when it could not be saved. */
        @JavascriptInterface public String keepPage(String url, String title, String html) {
            if (url == null || !Sanitizer.isHttp(url)) return "";
            String t = Sanitizer.collapse(title == null ? "" : title);
            if (t.isEmpty()) t = Share.hostOf(url);
            if (t.length() > 200) t = t.substring(0, 200);
            long id = db.addShared(url, t);
            if (id < 0) return "";
            db.saveArticle(id, html == null ? "" : html);
            sync(id);
            return "" + id;
        }
        /** Passages from the Stash that match a question, each with its article link: [{n, id, kind, text, title, link, source}]. */
        @JavascriptInterface public String searchStash(String question) { return db.passagesJson(question == null ? "" : question); }
        /** True when a meaning search can add passages: a Gemini key and at least one kept passage with a vector. */
        @JavascriptInterface public boolean meaningReady() { return !prefs.getString("geminiKey", "").isEmpty() && db.hasPassageVectors(); }
        /** The keyword passages merged with those close in meaning (marked "meaning"); read with geminiResult("m:" + question). */
        @JavascriptInterface public void meaningStash(final String question) {
            gem("m:" + (question == null ? "" : question), () -> {
                String q = question == null ? "" : question;
                byte[] qv = MeaningWorker.question(MainActivity.this, q);
                if (qv == null) throw new Gemini.GeminiException("No network, so only the word search ran.");
                return db.passagesJson(db.searchBoth(q, qv));
            });
        }
        /** "Answer with Gemini": answers only from those passages, with [n] citations. The result is read with geminiResult("ask"). */
        @JavascriptInterface public void askStash(final String question) {
            gem("ask", () -> {
                String q = question == null ? "" : question;
                java.util.List<Passages.Passage> ps = db.hasPassageVectors() ? db.searchBoth(q, MeaningWorker.question(MainActivity.this, q)) : db.searchPassages(q);
                if (ps.isEmpty()) return Passages.NO_ANSWER;
                java.util.List<String[]> in = new java.util.ArrayList<>();
                for (Passages.Passage p : ps) in.add(new String[]{p.title, p.text});
                String answer = Gemini.ask(apiKey(), Gemini.answerRequest(question, in), Refresher.AGENT).trim();
                if (answer.contains(Passages.NO_ANSWER)) return Passages.NO_ANSWER;
                answer = Passages.checkCitations(answer, ps.size());
                if (Passages.citations(answer, ps.size()) == 0) throw new Gemini.GeminiException("Gemini did not cite your passages, so its answer is not shown. Read the passages above instead.");
                return answer;
            });
        }
        /** Reads the item aloud in the Speaker service (works with the screen off); it goes on with the play queue. */
        @JavascriptInterface public void listenPlay(String id) {
            final long item;
            try { item = Long.parseLong(id); } catch (RuntimeException e) { return; }
            if (db.listenInput(item) == null) { runOnUiThread(() -> android.widget.Toast.makeText(MainActivity.this, "There is no text to read aloud for this item", android.widget.Toast.LENGTH_LONG).show()); return; }
            askNotificationPermission();
            sendToSpeaker(Speaker.PLAY, item);
        }
        /** Starts the play queue: kept articles that were not heard to the end, newest kept first. */
        @JavascriptInterface public void listenQueue() {
            java.util.List<Long> q = db.listenQueue();
            if (q.isEmpty()) return;
            askNotificationPermission();
            sendToSpeaker(Speaker.PLAY, q.get(0));
        }
        @JavascriptInterface public int listenQueueCount() { try { return db.listenQueue().size(); } catch (Exception e) { return 0; } }
        @JavascriptInterface public String listenState() { return Speaker.state(); }
        @JavascriptInterface public void listenToggle() { if (Speaker.isActive()) sendToSpeaker(Speaker.TOGGLE, -1); }
        @JavascriptInterface public void listenNext() { if (Speaker.isActive()) sendToSpeaker(Speaker.NEXT, -1); }
        @JavascriptInterface public void listenStop() { if (Speaker.isActive()) sendToSpeaker(Speaker.STOP, -1); }
        @JavascriptInterface public int listenRate() { return Listen.rate(prefs.getInt("ttsRate", 100)); }
        @JavascriptInterface public void setListenRate(int pct) {
            prefs.edit().putInt("ttsRate", Listen.rate(pct)).apply();
            if (Speaker.isActive()) sendToSpeaker(Speaker.RATE, -1);
        }
        /** Text size of the whole app in percent (70 to 170); the WebView scales every text, not only the reader's. */
        @JavascriptInterface public int textZoom() { return prefs.getInt("textZoom", 100); }
        @JavascriptInterface public int setTextZoom(int pct) {
            final int z = Pinch.clamp(pct);
            prefs.edit().putInt("textZoom", z).apply();
            runOnUiThread(() -> web.getSettings().setTextZoom(z));
            return z;
        }
        /** The note as Markdown, the same text as its .md file; "" when the item is not kept. */
        @JavascriptInterface public String noteMarkdown(String id) {
            try { String m = Exporter.markdown(db, Long.parseLong(id)); return m == null ? "" : m; } catch (RuntimeException e) { return ""; }
        }
        /** Opens the note's .md file in an app the reader picks (Obsidian, an editor ...). */
        @JavascriptInterface public void openNoteFile(final String id) {
            new Thread(() -> {
                long item;
                try { item = Long.parseLong(id); } catch (RuntimeException e) { return; }
                Uri u = Exporter.fileUri(MainActivity.this, db, item);
                if (u == null) { Exporter.write(MainActivity.this, db, item); u = Exporter.fileUri(MainActivity.this, db, item); }
                final Uri file = u;
                runOnUiThread(() -> {
                    if (file == null) { android.widget.Toast.makeText(MainActivity.this, "The note file was not found. Check the export folder in Stash, Options.", android.widget.Toast.LENGTH_LONG).show(); return; }
                    Intent v = new Intent(Intent.ACTION_VIEW).setDataAndType(file, "text/markdown").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    try { startActivity(Intent.createChooser(v, "Open note")); }
                    catch (RuntimeException e) { android.widget.Toast.makeText(MainActivity.this, "No app on this phone can open a Markdown file.", android.widget.Toast.LENGTH_LONG).show(); }
                });
            }, "open-note").start();
        }
        @JavascriptInterface public void setBack(boolean open) { backOpen = open; }
        @JavascriptInterface public String notesJson() { try { return db.notesJson(); } catch (Exception e) { return "{\"items\":[],\"paths\":[]}"; } }
        @JavascriptInterface public void saveArticle(String id, String html) { db.saveArticle(Long.parseLong(id), html); }
        @JavascriptInterface public void setSourceEnabled(String id, boolean on) { db.setEnabled(Long.parseLong(id), on); }
        @JavascriptInterface public void removeSource(String id) { db.removeSource(Long.parseLong(id)); }
        @JavascriptInterface public void restoreSource(String id, boolean on) { db.restoreSource(Long.parseLong(id), on); }
        @JavascriptInterface public void star(String id, boolean on) { db.setStar(Long.parseLong(id), on); }
        /** Opens the episode in the phone's own audio player; the address comes from the database, never from the page. */
        @JavascriptInterface public void play(String id) {
            String u;
            try { u = db.itemAudio(Long.parseLong(id)); } catch (Exception e) { return; }
            if (u == null || !u.startsWith("https://")) return;
            final String url = u;
            runOnUiThread(() -> {
                try { startActivity(new Intent(Intent.ACTION_VIEW).setDataAndType(Uri.parse(url), "audio/*")); }
                catch (Exception e) { try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))); } catch (Exception e2) { /* no app can play it */ } }
            });
        }
        @JavascriptInterface public String recall() { try { return db.recallJson(); } catch (Exception e) { return "[]"; } }
        @JavascriptInterface public String related(String id, int max) { try { return db.relatedJson(Long.parseLong(id), Math.max(1, Math.min(3, max))); } catch (Exception e) { return "[]"; } }
        @JavascriptInterface public void recallAnswer(String id, boolean ok) { db.recallAnswer(Long.parseLong(id), ok); }
        /** Not useful: drops this one card for good. */
        @JavascriptInterface public void recallDrop(String id) { db.recallDrop(Long.parseLong(id)); }
        @JavascriptInterface public boolean geminiKeySet() { return !prefs.getString("geminiKey", "").isEmpty(); }
        @JavascriptInterface public String setGeminiKey(String k) {
            String v = k == null ? "" : k.trim();
            if (!v.isEmpty() && (v.length() < 20 || v.length() > 200 || v.matches(".*\\s.*"))) return "That does not look like an API key.";
            prefs.edit().putString("geminiKey", v).apply();
            if (!v.isEmpty()) { NoteWorker.kick(MainActivity.this); MeaningWorker.kick(MainActivity.this); }
            return "";
        }
        @JavascriptInterface public boolean s2KeySet() { return !prefs.getString("s2Key", "").isEmpty(); }
        /** Saves (or, with an empty text, removes) the Semantic Scholar key. Returns "" or a message. */
        @JavascriptInterface public String setS2Key(String k) {
            String v = k == null ? "" : k.trim();
            if (!v.isEmpty() && !QuerySource.validS2Key(v)) return "That does not look like a Semantic Scholar API key.";
            prefs.edit().putString("s2Key", v).apply();
            Refresher.loadKeys(MainActivity.this);
            if (!v.isEmpty()) { db.clearS2Backoff(); refreshInBackground(); }
            return "";
        }
        @JavascriptInterface public boolean ytKeySet() { return !prefs.getString("ytKey", "").isEmpty(); }
        /** Saves (or, with an empty text, removes) the YouTube Data API key, used only to search YouTube for learning path videos. */
        @JavascriptInterface public String setYtKey(String k) {
            String v = k == null ? "" : k.trim();
            if (!v.isEmpty() && !PathFinder.validKey(v)) return "That does not look like a YouTube API key (it starts with AIza).";
            prefs.edit().putString("ytKey", v).apply();
            Refresher.loadKeys(MainActivity.this);
            return "";
        }
        @JavascriptInterface public boolean oaKeySet() { return !prefs.getString("oaKey", "").isEmpty(); }
        /** Saves (or, with an empty text, removes) the OpenAlex key. Returns "" or a message. */
        @JavascriptInterface public String setOaKey(String k) {
            String v = k == null ? "" : k.trim();
            if (!v.isEmpty() && !QuerySource.validOaKey(v)) return "That does not look like an OpenAlex API key.";
            prefs.edit().putString("oaKey", v).apply();
            Refresher.loadKeys(MainActivity.this);
            if (!v.isEmpty()) { db.clearOaBackoff(); refreshInBackground(); }
            return "";
        }
        @JavascriptInterface public void testGemini() {
            gem("test", () -> "Gemini accepted the key (" + Gemini.MODEL + " answered: " + Gemini.ask(apiKey(), Gemini.pingRequest(), Refresher.AGENT).trim() + ").");
        }
        /** "" while the job runs, then "ok:..." or "err:..." once. */
        @JavascriptInterface public String geminiResult(String key) { String v = gemResults.remove(key); return v == null ? "" : v; }
        @JavascriptInterface public String weekAsk() { return db.weekAskJson(System.currentTimeMillis()); }
        /** Saves your line for last week (empty = skip) and rewrites the week's note file. */
        @JavascriptInterface public void weekAnswer(String start, String text) {
            try {
                final String[] w = db.weekAnswer(Long.parseLong(start), text);
                if (w != null && Exporter.enabled(MainActivity.this)) new Thread(() -> Exporter.writeText(MainActivity.this, w[0], w[1]), "week-answer").start();
            } catch (NumberFormatException ignored) { }
        }
        @JavascriptInterface public String weekJson(String start) { try { return db.weekJson(Long.parseLong(start)); } catch (Exception e) { return "{}"; } }
        @JavascriptInterface public String pathJson(String topic) { return db.pathJson(topic); }
        /** Make notes, pressed by the reader: 3 recall questions. The notes made on their own after a keep use the same function. */
        @JavascriptInterface public void makeNotes(final String id) {
            gem("notes:" + id, () -> {
                long item = Long.parseLong(id);
                db.setWanted(item, 0); // the worker leaves it alone
                return NoteWorker.make(MainActivity.this, item, 3);
            });
        }
        /** Learn fast: a learning path of checked free material for one topic (it may have nothing kept yet). */
        @JavascriptInterface public void makePath(final String topic) {
            gem("path:" + topic, () -> PathMaker.make(MainActivity.this, topic, false));
        }
        /** Start over: a path from zero, without using what you did with the earlier one (that is kept). */
        @JavascriptInterface public void makePathFresh(final String topic) {
            gem("path:" + topic, () -> PathMaker.make(MainActivity.this, topic, true));
        }
        /** A path step skipped with a reason: know, notforme or hard. False when it is not a step of a current path. */
        @JavascriptInterface public boolean pathReason(String id, String reason) { return db.pathReason(Long.parseLong(id), reason); }
        /** The next step of the path in use, for the plain Feed: {card, slot} or {}. */
        @JavascriptInterface public String pathNext(int articles) { return db.pathNextJson(articles); }
        /** "Gemini today: N notes, M path searches". */
        @JavascriptInterface public String geminiToday() { return NoteWorker.todayLine(MainActivity.this); }
        @JavascriptInterface public void openUrl(String url) {
            if (url == null || !(url.startsWith("https://") || url.startsWith("http://"))) return;
            runOnUiThread(() -> startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))));
        }
    }

    @Override protected void onDestroy() { web.destroy(); super.onDestroy(); }
}
