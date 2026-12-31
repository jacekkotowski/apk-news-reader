package pl.stashreader;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.util.Log;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;

/**
 * What the learning cards need from the phone: their progress, the packs (from the APK or downloaded), a file for a backup, GitHub's page for a new idea.
 * The page knows it as "Cards"; the screens are in app/assets/cards/app.js. Slow answers come back through window.cardEvent(name, ok, text).
 */
final class CardBridge {
    private static final String TAG = "StashCards", IDEA_PAGE = "https://github.com/jacekkotowski/apk-stash-reader/issues/new";
    private static final int SAVE = 42, OPEN = 43; // beside MainActivity's own request codes
    private final Activity app;
    private final WebView web;
    private final CardStore store;
    private final CardFeed feed;
    private volatile String pending; // the backup's text while the "save file" screen is open
    private volatile String place;   // the card the user is on; Android gives it back when it had closed the app

    CardBridge(Activity app, WebView web, Bundle b) {
        this.app = app; this.web = web;
        store = new CardStore(app.getFilesDir());
        feed = new CardFeed(new File(app.getNoBackupFilesDir(), "packs"), CardFeed.BASE, "StashReader/" + MainActivity.VERSION);
        pending = b == null ? null : b.getString("cardsPending");
        place = b == null ? "" : b.getString("cardsPlace", "");
    }

    void save(Bundle b) { b.putString("cardsPending", pending); b.putString("cardsPlace", place); }

    /** The answer of the "save file" or "open file" screen; false when it was not for the cards. */
    boolean result(final int code, int result, Intent data) {
        if (code != SAVE && code != OPEN) return false;
        final Uri u = data == null ? null : data.getData();
        final String text = pending;
        if (code == SAVE) pending = null;
        if (result != Activity.RESULT_OK || u == null) return true; // cancelled
        new Thread(() -> {
            try {
                if (code == SAVE) {
                    if (text == null) throw new IOException("The backup was lost. Please try again.");
                    try (OutputStream o = app.getContentResolver().openOutputStream(u, "wt")) { o.write(text.getBytes(StandardCharsets.UTF_8)); }
                    tell("saved", true, "Keep the file somewhere other than this phone too.");
                } else {
                    String t;
                    try (InputStream in = app.getContentResolver().openInputStream(u)) { t = CardStore.text(in); }
                    tell("file", true, t);
                }
            } catch (Exception e) {
                Log.w(TAG, "file failed", e);
                tell(code == SAVE ? "saved" : "file", false, String.valueOf(e.getMessage()));
            }
        }, "cards-file").start();
        return true;
    }

    private void tell(String name, boolean ok, String text) {
        app.runOnUiThread(() -> web.evaluateJavascript("window.cardEvent&&cardEvent(" + JSONObject.quote(name) + "," + ok + "," + JSONObject.quote(text) + ")", null));
    }

    private void files(Intent i, int code, String name) {
        app.runOnUiThread(() -> { try { app.startActivityForResult(i, code); } catch (Exception e) { tell(name, false, "This phone has no app for files."); } });
    }

    private InputStream asset(String name) {
        try { return app.getAssets().open("cards/packs/" + name); } catch (IOException e) { return null; } // not in the app: it was or will be downloaded
    }

    /** A reason a person can read: my own words, or that there is no connection. */
    private static String why(IOException e) {
        return e.getClass() == IOException.class && e.getMessage() != null ? e.getMessage() : "GitHub could not be reached. Is the phone online?";
    }

    @JavascriptInterface public void keepPlace(String s) { place = s; }
    @JavascriptInterface public String place() { return place; }
    @JavascriptInterface public String loadProgress() {
        try { return store.load(); } catch (IOException e) { Log.w(TAG, "load failed", e); return "unreadable"; }
    }
    @JavascriptInterface public boolean saveProgress(String s) {
        try { store.save(s); return true; } catch (IOException e) { Log.w(TAG, "save failed", e); return false; }
    }
    @JavascriptInterface public void keepUnreadable() {
        try { store.keepUnreadable(); } catch (IOException e) { Log.w(TAG, "keep failed", e); }
    }
    @JavascriptInterface public void saveFile(String name, String text) {
        pending = text;
        files(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/json").putExtra(Intent.EXTRA_TITLE, name), SAVE, "saved");
    }
    @JavascriptInterface public void openFile() {
        files(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"), OPEN, "file");
    }
    /** Asks GitHub for the list of packs; the answer is the event "index". */
    @JavascriptInterface public void feedIndex() {
        new Thread(() -> { try { tell("index", true, feed.index()); } catch (IOException e) { Log.w(TAG, "no list: " + e); tell("index", false, why(e)); } }, "cards-list").start();
    }
    /** Makes sure one pack is on the phone; the answer is the event "pack". One at a time. */
    @JavascriptInterface public void feedPack(String name, String sha) {
        new Thread(() -> {
            try (InputStream in = CardFeed.isPack(name) ? asset(name) : null) { feed.pack(name, sha, in); tell("pack", true, ""); }
            catch (IOException e) { Log.w(TAG, "no pack: " + e); tell("pack", false, why(e)); }
        }, "cards-pack").start();
    }
    @JavascriptInterface public boolean feedKeep(String index) {
        try { feed.saveIndex(index); return true; } catch (IOException e) { Log.w(TAG, "list not saved", e); return false; }
    }
    /** A downloaded pack or list, "" when there is none. */
    @JavascriptInterface public String feedRead(String name) {
        try { return feed.read(name); } catch (IOException e) { Log.w(TAG, "pack unreadable", e); return ""; }
    }
    /** A pack or the list as it is inside the app, "" when there is none. */
    @JavascriptInterface public String inApp(String name) {
        if (!CardFeed.INDEX.equals(name) && !CardFeed.isPack(name)) return "";
        try (InputStream in = asset(name)) { return in == null ? "" : new String(CardFeed.bytes(in), StandardCharsets.UTF_8); } catch (IOException e) { Log.w(TAG, "asset unreadable", e); return ""; }
    }
    /** Opens GitHub's page for a new request with the idea filled in; nothing is sent until the user submits it there. */
    @JavascriptInterface public boolean openIdea(String title, String body) {
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(IDEA_PAGE).buildUpon().appendQueryParameter("title", "Cards: " + title).appendQueryParameter("body", body).build());
        try { app.startActivity(i); return true; } catch (Exception e) { Log.w(TAG, "no browser"); return false; }
    }
    @JavascriptInterface public void share(String text) {
        Intent i = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text);
        app.runOnUiThread(() -> app.startActivity(Intent.createChooser(i, "Share")));
    }
}
