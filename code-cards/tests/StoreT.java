import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.util.HashMap;
import java.util.Map;
import pl.codecards.*;

public class StoreT {
    static int n;
    static void ok(String name, boolean b) { if (!b) throw new AssertionError(name); n++; }
    interface Job { void run() throws Exception; }
    static String fails(Job j) { try { j.run(); return ""; } catch (Exception e) { return String.valueOf(e.getMessage()) + " "; } }
    public static void main(String[] a) throws Exception {
        File d = Files.createTempDirectory("cc").toFile(); Store s = new Store(d);
        ok("nothing saved yet reads as empty", s.load().isEmpty());
        s.save("{\"a\":\"żółć\"}"); ok("saved text comes back, Polish letters too", s.load().equals("{\"a\":\"żółć\"}"));
        s.save("2"); ok("saving again replaces it", s.load().equals("2"));
        ok("no half file is left", !new File(d, "progress.json.part").exists());
        s.keepUnreadable(); ok("an unreadable file is kept under another name", s.load().isEmpty() && new File(d, "progress-unreadable.json").exists());
        boolean refused = false; try { Store.text(new ByteArrayInputStream(new byte[Store.MAX + 1])); } catch (IOException e) { refused = true; }
        ok("a file too big to be a backup is refused", refused);
        ok("the root is the page", "index.html".equals(Serve.path("/")));
        ok("a pack is served", "packs/a.json".equals(Serve.path("/packs/a.json")));
        ok("parent folders are refused", Serve.path("/../x") == null && Serve.path("/a//b") == null);
        Token t = new Token(d); String good = "github_pat_" + "Ab1_".repeat(20);
        ok("no token reads as empty", t.load().isEmpty() && t.end().isEmpty());
        ok("what is not a GitHub token is refused", !t.save("hello") && !t.save("") && !t.save(null) && !t.save(good + "<b>") && t.load().isEmpty());
        ok("a pasted token loses its spaces and line breaks", t.save("  " + good + "\n") && t.load().equals(good));
        ok("the page can learn only the last four characters", t.end().equals("Ab1_"));
        ok("a refused token leaves the old one", !t.save("x") && t.load().equals(good));
        ok("a removed token is gone", t.remove() && t.load().isEmpty() && t.remove());
        // Downloads, from a small web server on this computer.
        Map<String, byte[]> net = new HashMap<>(); int[] asked = {0};
        HttpServer web = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        web.createContext("/", x -> { asked[0]++; byte[] r = net.get(x.getRequestURI().getPath()); if (r == null) x.sendResponseHeaders(404, -1); else { x.sendResponseHeaders(200, r.length); x.getResponseBody().write(r); } x.close(); });
        web.start();
        File p = new File(d, "packs"); Feed f = new Feed(p, "http://127.0.0.1:" + web.getAddress().getPort() + "/");
        byte[] one = "{\"a\":\"żółć\"}".getBytes(StandardCharsets.UTF_8), two = "{\"b\":2}".getBytes(StandardCharsets.UTF_8);
        ok("a missing list is said in words", fails(() -> f.index()).contains("404"));
        net.put("/index.json", "list".getBytes()); ok("the list is read but not kept yet", f.index().equals("list") && f.read("index.json").isEmpty());
        net.put("/a-1.json", one); f.pack("a-1.json", Feed.sha256(one), null); ok("a pack is downloaded and comes back", f.read("a-1.json").equals("{\"a\":\"żółć\"}"));
        int k = asked[0]; f.pack("a-1.json", Feed.sha256(one), null); ok("a pack already on the phone is not downloaded again", asked[0] == k);
        ok("a pack that is not what the list says is refused and the old one stays", !fails(() -> f.pack("a-1.json", Feed.sha256(two), null)).isEmpty() && f.read("a-1.json").contains("a"));
        net.put("/a-1.json", two); f.pack("a-1.json", Feed.sha256(two), null); ok("a corrected pack replaces the old one", f.read("a-1.json").equals("{\"b\":2}"));
        k = asked[0]; f.pack("a-1.json", Feed.sha256(one), new ByteArrayInputStream(one)); ok("a pack inside the app is not downloaded, and an older download goes", asked[0] == k && f.read("a-1.json").isEmpty());
        for (String bad : new String[] {"../x.json", "a/b.json", "index.json", "A.json", "a.js", "", null}) ok("the name " + bad + " is refused", !fails(() -> f.pack(bad, Feed.sha256(one), null)).isEmpty());
        net.put("/big.json", new byte[2 * 1024 * 1024 + 1]); ok("a file too big is refused", fails(() -> f.pack("big.json", Feed.sha256(one), null)).contains("too big"));
        f.saveIndex("list"); ok("the kept list comes back", f.read("index.json").equals("list"));
        web.stop(0); ok("without a connection it fails and nothing is lost", !fails(() -> f.index()).isEmpty() && f.read("index.json").equals("list"));
        ok("the app only knows the project's own address", Feed.BASE.startsWith("https://raw.githubusercontent.com/jacekkotowski/apk-code-cards/main/"));
        System.out.println("java: " + n + " passed");
    }
}
