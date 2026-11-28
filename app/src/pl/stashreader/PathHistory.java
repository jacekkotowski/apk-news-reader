package pl.stashreader;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * What you did with the steps of your earlier learning paths on one topic, so that Continue learning starts where you are.
 * No Android imports. Only what you said or did counts: a step kept as done, a step you said you already know, one that was
 * too hard, one that was not for you, and one skipped without a reason. Keeping other items on the topic is interest, not
 * knowledge, and "not for me" never counts as knowing something.
 */
final class PathHistory {
    private PathHistory() {}

    static final String DONE = "done", KNOW = "know", NOT_FOR_ME = "notforme", HARD = "hard", SKIPPED = "skipped";
    /** Characters of history sent to Gemini at most, and items per group. */
    static final int MAX_TEXT = 3000, MAX_PER_GROUP = 12;

    static final class Row {
        final String link, title, step, state;
        Row(String link, String title, String step, String state) {
            this.link = link == null ? "" : link; this.title = title == null ? "" : title;
            this.step = step == null ? "" : step; this.state = state == null ? "" : state;
        }
    }

    /** A reason the reader can give when skipping a step. */
    static boolean isReason(String s) { return KNOW.equals(s) || NOT_FOR_ME.equals(s) || HARD.equals(s); }

    /**
     * The state to record for a step whose item is now in itemState (Db.NEW 0, KEPT 1, DONE 2, LESS 3), given what was
     * recorded before (or ""). null: nothing to write. A kept step is done; a skipped one keeps the reason you gave.
     */
    static String merge(String before, int itemState) {
        String b = before == null ? "" : before;
        if (itemState == 1) return DONE;
        if (itemState == 3) return isReason(b) ? b : SKIPPED;
        return null; // unread or expired: it may be offered again
    }

    /** True when the history shows progress: something done, known, or tried and found too hard. */
    static boolean progress(List<Row> rows) {
        for (Row r : rows) if (DONE.equals(r.state) || KNOW.equals(r.state) || HARD.equals(r.state)) return true;
        return false;
    }

    private static int count(List<Row> rows, String state) { int n = 0; for (Row r : rows) if (state.equals(r.state)) n++; return n; }

    /** The block for Gemini: titles and links only, grouped by what you did; "" when there is nothing. */
    static String prompt(List<Row> rows) {
        StringBuilder b = new StringBuilder();
        group(b, rows, KNOW, "I already know these (I skipped them as known):");
        group(b, rows, DONE, "I did these:");
        group(b, rows, HARD, "These were too hard for me:");
        group(b, rows, NOT_FOR_ME, "These were not useful to me (this says what kind of material I do not want, not that I know it):");
        group(b, rows, SKIPPED, "I skipped these without saying why (do not assume I know them):");
        String s = b.toString().trim();
        return s.length() > MAX_TEXT ? s.substring(0, MAX_TEXT) : s;
    }

    private static void group(StringBuilder b, List<Row> rows, String state, String head) {
        int n = 0;
        for (Row r : rows) {
            if (!state.equals(r.state)) continue;
            if (n == 0) b.append(head).append('\n');
            if (++n > MAX_PER_GROUP) break;
            String t = Sanitizer.collapse(r.title.replace('\n', ' '));
            if (t.length() > 120) t = t.substring(0, 120);
            b.append("- ").append(t.isEmpty() ? "(untitled)" : t);
            if (!r.step.isEmpty()) b.append(" [step: ").append(oneLine(r.step, 80)).append(']');
            if (!r.link.isEmpty()) b.append(' ').append(r.link);
            b.append('\n');
        }
        if (n > 0) b.append('\n');
    }

    /** Keys of every resource in the history (PathFinder.dedupKey), so a new path never repeats one. */
    static Set<String> exclude(List<Row> rows) {
        Set<String> out = new HashSet<>();
        for (Row r : rows) if (!r.link.isEmpty()) out.add(PathFinder.dedupKey(r.link));
        return out;
    }

    /** The sentence shown to the reader: "Continues from your last path: 3 you knew, 2 done, 1 too hard." or "". */
    static String line(List<Row> rows) {
        List<String> parts = new ArrayList<>();
        int k = count(rows, KNOW), d = count(rows, DONE), h = count(rows, HARD), n = count(rows, NOT_FOR_ME), s = count(rows, SKIPPED);
        if (k > 0) parts.add(k + " you knew");
        if (d > 0) parts.add(d + " done");
        if (h > 0) parts.add(h + " too hard");
        if (n > 0) parts.add(n + " not for you");
        if (s > 0) parts.add(s + " skipped");
        if (parts.isEmpty()) return "";
        return (progress(rows) ? "Continues from your last path: " : "Leaves out what you skipped: ") + String.join(", ", parts) + ".";
    }

    /** A section for the path note: what came before this path, by what you did. "" when there is nothing. */
    static String markdown(List<Row> rows) {
        if (rows.isEmpty()) return "";
        StringBuilder b = new StringBuilder("\n## Before this path\n\n");
        String[][] g = {{KNOW, "already known"}, {DONE, "done"}, {HARD, "too hard"}, {NOT_FOR_ME, "not for me"}, {SKIPPED, "skipped"}};
        for (String[] x : g) for (Row r : rows) {
            if (!x[0].equals(r.state)) continue;
            String t = oneLine(r.title, 160).replace("[", "(").replace("]", ")");
            b.append(x[0].equals(DONE) ? "- [x] " : "- ");
            if (r.link.isEmpty()) b.append(t); else b.append('[').append(t.isEmpty() ? r.link : t).append("](").append(r.link.replace(")", "%29").replace(" ", "%20")).append(')');
            b.append(" (").append(x[1]).append(")\n");
        }
        return b.toString();
    }

    private static String oneLine(String s, int max) {
        String t = Sanitizer.collapse(s == null ? "" : s.replace('\n', ' ').replace('\r', ' '));
        return t.length() > max ? t.substring(0, max).trim() : t;
    }
}
