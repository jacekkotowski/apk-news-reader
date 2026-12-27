package pl.codecards;

import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;

/** The Copilot token, kept in a folder Android never backs up. The page only ever gets its last four characters (no Android imports). */
public final class Token {
    private final File file;
    public Token(File noBackupDir) { file = new File(noBackupDir, "copilot-token.txt"); }

    /** The token without the spaces and line breaks a paste brings, or null when it is not a fine-grained GitHub token. */
    public static String clean(String s) {
        if (s == null) return null;
        String t = s.replaceAll("\\s", "");
        return t.matches("github_pat_[A-Za-z0-9_]{20,300}") ? t : null;
    }

    public synchronized boolean save(String s) throws IOException {
        String t = clean(s);
        if (t == null) return false;
        Store.write(file, t);
        return true;
    }

    /** The token, or "" when none is saved. */
    public synchronized String load() throws IOException {
        if (!file.exists()) return "";
        try (InputStream in = new FileInputStream(file)) { return Store.text(in); }
    }

    public synchronized String end() throws IOException { String t = load(); return t.isEmpty() ? "" : t.substring(t.length() - 4); }

    public synchronized boolean remove() { return !file.exists() || file.delete(); }
}
