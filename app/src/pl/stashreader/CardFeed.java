package pl.stashreader;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;

/** Downloads card packs from the project's feed folder and keeps them on the phone (no Android imports). It can reach no other address. */
final class CardFeed {
    public static final String BASE = "https://raw.githubusercontent.com/jacekkotowski/apk-stash-reader/main/code-cards/feed/";
    public static final String INDEX = "index.json";
    static final int MAX = 2 * 1024 * 1024;
    private final File dir;
    private final String base, agent;
    public CardFeed(File dir, String base, String agent) { this.dir = dir; this.base = base; this.agent = agent; }

    public static boolean isPack(String name) { return name != null && !name.equals(INDEX) && name.matches("[a-z0-9-]{1,40}\\.json"); }

    public static String sha256(byte[] b) {
        try {
            StringBuilder s = new StringBuilder();
            for (byte x : MessageDigest.getInstance("SHA-256").digest(b)) s.append(String.format("%02x", x));
            return s.toString();
        } catch (NoSuchAlgorithmException e) { throw new IllegalStateException(e); }
    }

    static byte[] bytes(InputStream in) throws IOException {
        ByteArrayOutputStream b = new ByteArrayOutputStream(); byte[] k = new byte[8192]; int n;
        while ((n = in.read(k)) > 0) { b.write(k, 0, n); if (b.size() > MAX) throw new IOException("The file is too big."); }
        return b.toByteArray();
    }

    private byte[] get(String name) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(base + name).openConnection();
        c.setConnectTimeout(15000); c.setReadTimeout(20000); c.setInstanceFollowRedirects(false); c.setUseCaches(false); c.setRequestProperty("User-Agent", agent);
        try {
            if (c.getResponseCode() != 200) throw new IOException("GitHub answered " + c.getResponseCode() + ".");
            try (InputStream in = c.getInputStream()) { return bytes(in); }
        } finally { c.disconnect(); }
    }

    /** The list of packs as it is on GitHub now. It is kept only with saveIndex, after every pack has arrived. */
    public String index() throws IOException { return new String(get(INDEX), StandardCharsets.UTF_8); }

    public synchronized void saveIndex(String text) throws IOException { dir.mkdirs(); CardStore.write(new File(dir, INDEX), text); }

    /** Makes sure the pack with this SHA-256 is on the phone; inApp is the same pack inside the APK, or null. */
    public synchronized void pack(String name, String sha, InputStream inApp) throws IOException {
        if (!isPack(name) || sha == null || !sha.matches("[0-9a-f]{64}")) throw new IOException("The list of cards is not valid.");
        File f = new File(dir, name);
        if (inApp != null && sha.equals(sha256(bytes(inApp)))) { f.delete(); return; }
        if (f.exists()) try (InputStream in = new FileInputStream(f)) { if (sha.equals(sha256(bytes(in)))) return; }
        byte[] b = get(name);
        if (!sha.equals(sha256(b))) throw new IOException("A pack is not complete yet. Try again in 5 minutes.");
        dir.mkdirs(); CardStore.write(f, new String(b, StandardCharsets.UTF_8));
    }

    /** A downloaded pack or the kept list; "" when there is none. */
    public synchronized String read(String name) throws IOException {
        File f = new File(dir, name);
        if (!(INDEX.equals(name) || isPack(name)) || !f.exists()) return "";
        try (InputStream in = new FileInputStream(f)) { return new String(bytes(in), StandardCharsets.UTF_8); }
    }
}
