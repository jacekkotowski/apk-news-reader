package pl.stashreader;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;

/** The progress file of the learning cards: written beside the old one and then swapped in, so a crash never leaves half a file (no Android imports). */
final class CardStore {
    public static final int MAX = 5 * 1024 * 1024;
    private final File file;
    public CardStore(File dir) { file = new File(dir, "cards-progress.json"); }

    /** The saved text, or "" when nothing was saved yet. */
    public synchronized String load() throws IOException {
        if (!file.exists()) return "";
        try (InputStream in = new FileInputStream(file)) { return text(in); }
    }

    public synchronized void save(String s) throws IOException { write(file, s); }

    static void write(File file, String s) throws IOException {
        File part = new File(file.getPath() + ".part");
        try (FileOutputStream o = new FileOutputStream(part)) { o.write(s.getBytes(StandardCharsets.UTF_8)); o.getFD().sync(); }
        Files.move(part.toPath(), file.toPath(), StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
    }

    /** A file the page could not read is kept under another name, not overwritten by the next answer. */
    public synchronized void keepUnreadable() throws IOException {
        if (file.exists()) Files.move(file.toPath(), new File(file.getParentFile(), "cards-progress-unreadable.json").toPath(), StandardCopyOption.REPLACE_EXISTING);
    }

    public static String text(InputStream in) throws IOException {
        ByteArrayOutputStream b = new ByteArrayOutputStream(); byte[] k = new byte[8192]; int n;
        while ((n = in.read(k)) > 0) { b.write(k, 0, n); if (b.size() > MAX) throw new IOException("The file is too big to be a backup."); }
        return new String(b.toByteArray(), StandardCharsets.UTF_8);
    }
}
