package pl.codecards;

/** Which file of the APK answers a page's request (no Android imports: tested on the PC). */
public final class Serve {
    private Serve() {}
    public static final String HOST = "appassets.local";

    public static String mime(String name) {
        if (name.endsWith(".html")) return "text/html";
        if (name.endsWith(".js")) return "text/javascript";
        if (name.endsWith(".json")) return "application/json";
        return "application/octet-stream";
    }

    /** "/packs/a.json" -> "packs/a.json"; null when it must be refused. */
    public static String path(String url) {
        if (url == null) return null;
        String p = url.startsWith("/") ? url.substring(1) : url;
        if (p.isEmpty()) return "index.html";
        if (p.indexOf('\\') >= 0 || p.indexOf('\0') >= 0) return null;
        for (String s : p.split("/", -1)) if (s.isEmpty() || s.equals(".") || s.equals("..")) return null;
        return p;
    }
}
