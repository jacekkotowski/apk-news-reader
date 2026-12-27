package pl.codecards;

import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.PersistableBundle;
import android.util.Log;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import org.json.JSONObject;

/** One WebView on the pages inside the APK, plus the bridge named Android. Only Feed.java uses the internet; the page itself cannot. */
public class MainActivity extends Activity {
    private static final String TAG = "CodeCards";
    private static final int SAVE = 1, OPEN = 2;
    private static final String IDEA_PAGE = "https://github.com/jacekkotowski/apk-code-cards/issues/new";
    private static final String SECRET_PAGE = "https://github.com/jacekkotowski/apk-code-cards/settings/secrets/actions/new";
    private WebView web;
    private Store store;
    private Token token;
    private Feed feed;
    private volatile String pending; // the backup's text while the "save file" screen is open
    private volatile String place = ""; // the screen and card the user is on; Android gives it back after a change of theme or when it had closed the app

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        store = new Store(getFilesDir());
        token = new Token(getNoBackupFilesDir());
        feed = new Feed(new java.io.File(getNoBackupFilesDir(), "packs"), Feed.BASE);
        if (b != null) { pending = b.getString("pending"); place = b.getString("place", ""); }
        web = new WebView(this);
        web.setBackgroundColor(0);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setBlockNetworkLoads(true);
        web.setWebViewClient(new Client());
        web.addJavascriptInterface(new Bridge(), "Android");
        FrameLayout root = new FrameLayout(this);
        root.addView(web, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        root.setOnApplyWindowInsetsListener((v, i) -> {
            if (android.os.Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets p = i.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(p.left, p.top, p.right, p.bottom);
            } else v.setPadding(i.getSystemWindowInsetLeft(), i.getSystemWindowInsetTop(), i.getSystemWindowInsetRight(), i.getSystemWindowInsetBottom());
            return i.consumeSystemWindowInsets();
        });
        setContentView(root);
        web.loadUrl("https://" + Serve.HOST + "/index.html");
    }

    @Override protected void onSaveInstanceState(Bundle b) { super.onSaveInstanceState(b); b.putString("pending", pending); b.putString("place", place); }

    @Override public void onBackPressed() {
        web.evaluateJavascript("!!(window.onBack&&window.onBack())", r -> { if (!"true".equals(r)) finish(); });
    }

    private void js(String fn, boolean ok, String text) {
        runOnUiThread(() -> web.evaluateJavascript("window." + fn + "&&window." + fn + "(" + ok + "," + JSONObject.quote(text) + ")", null));
    }

    @Override protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        final Uri u = data == null ? null : data.getData();
        final String text = pending;
        if (code == SAVE) pending = null;
        if (result != RESULT_OK || u == null) return; // cancelled
        new Thread(() -> {
            try {
                if (code == SAVE) {
                    if (text == null) throw new IOException("The backup was lost. Please try again.");
                    try (OutputStream o = getContentResolver().openOutputStream(u, "wt")) { o.write(text.getBytes(StandardCharsets.UTF_8)); }
                    js("onSaved", true, "Keep the file somewhere other than this phone too.");
                } else if (code == OPEN) {
                    String t;
                    try (InputStream in = getContentResolver().openInputStream(u)) { t = Store.text(in); }
                    js("onFile", true, t);
                }
            } catch (Exception e) {
                Log.w(TAG, "file failed", e);
                js(code == SAVE ? "onSaved" : "onFile", false, String.valueOf(e.getMessage()));
            }
        }).start();
    }

    private void open(Intent i, int code, String fn) {
        runOnUiThread(() -> { try { startActivityForResult(i, code); } catch (Exception e) { js(fn, false, "This phone has no app for files."); } });
    }

    private InputStream inApp(String name) {
        if (!Feed.isPack(name)) return null;
        try { return getAssets().open("packs/" + name); } catch (IOException e) { return null; } // not in the app: it will be downloaded
    }

    /** A reason a person can read: my own words, or that there is no connection. */
    private static String why(IOException e) {
        return e.getClass() == IOException.class && e.getMessage() != null ? e.getMessage() : "GitHub could not be reached. Is the phone online?";
    }

    private class Bridge {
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
            open(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/json").putExtra(Intent.EXTRA_TITLE, name), SAVE, "onSaved");
        }
        @JavascriptInterface public void openFile() {
            open(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"), OPEN, "onFile");
        }
        /** The last four characters of the saved token, "" for none. The page never gets the whole token back. */
        @JavascriptInterface public String tokenEnd() {
            try { return token.end(); } catch (IOException e) { Log.w(TAG, "token unreadable"); return ""; }
        }
        @JavascriptInterface public boolean saveToken(String s) {
            try { return token.save(s); } catch (IOException e) { Log.w(TAG, "token not saved"); return false; }
        }
        @JavascriptInterface public boolean removeToken() { return token.remove(); }
        /** Copies the token, marked as sensitive so the phone does not show it in its clipboard preview; then opens GitHub's page for it. */
        @JavascriptInterface public boolean copyToken(boolean openGitHub) {
            final String t;
            try { t = token.load(); } catch (IOException e) { return false; }
            if (t.isEmpty()) return false;
            runOnUiThread(() -> {
                ClipData c = ClipData.newPlainText("Copilot token", t);
                PersistableBundle x = new PersistableBundle(); x.putBoolean("android.content.extra.IS_SENSITIVE", true);
                c.getDescription().setExtras(x);
                getSystemService(ClipboardManager.class).setPrimaryClip(c);
                if (openGitHub) try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(SECRET_PAGE))); } catch (Exception e) { Log.w(TAG, "no browser"); }
            });
            return true;
        }
        /** Asks GitHub for the list of packs; the answer comes to window.onFeed(ok, text). */
        @JavascriptInterface public void feedIndex() {
            new Thread(() -> { try { js("onFeed", true, feed.index()); } catch (IOException e) { Log.w(TAG, "no feed: " + e); js("onFeed", false, why(e)); } }).start();
        }
        /** Makes sure one pack is on the phone; the answer comes to window.onPack(ok, reason). One at a time. */
        @JavascriptInterface public void feedPack(String name, String sha) {
            new Thread(() -> {
                try (InputStream in = inApp(name)) { feed.pack(name, sha, in); js("onPack", true, ""); }
                catch (IOException e) { Log.w(TAG, "no pack: " + e); js("onPack", false, why(e)); }
            }).start();
        }
        @JavascriptInterface public boolean feedKeep(String index) {
            try { feed.saveIndex(index); return true; } catch (IOException e) { Log.w(TAG, "list not saved", e); return false; }
        }
        @JavascriptInterface public String feedRead(String name) {
            try { return feed.read(name); } catch (IOException e) { Log.w(TAG, "pack unreadable", e); return ""; }
        }
        /** Opens GitHub's page for a new request with the idea filled in; nothing is sent until the user submits it there. */
        @JavascriptInterface public boolean openIdea(String title, String body) {
            Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(IDEA_PAGE).buildUpon().appendQueryParameter("title", "Cards: " + title).appendQueryParameter("body", body).build());
            try { startActivity(i); return true; } catch (Exception e) { Log.w(TAG, "no browser"); return false; }
        }
        @JavascriptInterface public void share(String text) {
            Intent i = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text);
            runOnUiThread(() -> startActivity(Intent.createChooser(i, "Share")));
        }
    }

    private class Client extends WebViewClient {
        @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
            String p = Serve.HOST.equals(r.getUrl().getHost()) ? Serve.path(r.getUrl().getPath()) : null;
            if (p != null) try { return new WebResourceResponse(Serve.mime(p), "UTF-8", getAssets().open(p)); } catch (IOException e) { Log.w(TAG, "no asset " + p); }
            return new WebResourceResponse("text/plain", "UTF-8", 404, "Not found", new HashMap<>(), new ByteArrayInputStream(new byte[0]));
        }
        @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return !Serve.HOST.equals(r.getUrl().getHost()); }
    }
}
