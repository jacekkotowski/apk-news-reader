package pl.stashreader;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * YouTube channels and playlists as sources: which feed belongs to an address, and the same videos from the official API for
 * the hours when YouTube's feed server does not answer. Pure logic, no network and no Android imports.
 */
final class YouTube {
    private YouTube() {}

    static final String FEED = "https://www.youtube.com/feeds/videos.xml?";
    private static final Pattern CHANNEL = Pattern.compile("^UC[A-Za-z0-9_-]{22}$"), LIST = Pattern.compile("^[A-Za-z0-9_-]{12,64}$");
    private static final Pattern CHANNEL_PATH = Pattern.compile("^/channel/(UC[A-Za-z0-9_-]{22})(?:/.*)?$"), HANDLE_PATH = Pattern.compile("^/@([^/]+)(?:/.*)?$");
    private static final Pattern TAG = Pattern.compile("<(?:link|meta)\\b[^>]*>", Pattern.CASE_INSENSITIVE);

    /** The feed that an address names by itself (a feed, /channel/UC... or a playlist), or "". */
    static String feedOf(String url) {
        if (!PathFinder.isYouTube(url)) return "";
        String p = PathFinder.pathOf(url);
        if (p.equals("/feeds/videos.xml")) {
            String c = PathFinder.query(url, "channel_id"), l = PathFinder.query(url, "playlist_id");
            return CHANNEL.matcher(c).matches() ? channelFeed(c) : LIST.matcher(l).matches() ? listFeed(l) : "";
        }
        Matcher m = CHANNEL_PATH.matcher(p);
        if (m.matches()) return channelFeed(m.group(1));
        String l = p.equals("/playlist") ? PathFinder.query(url, "list") : "";
        return LIST.matcher(l).matches() ? listFeed(l) : "";
    }

    static String channelFeed(String id) { return FEED + "channel_id=" + id; }
    private static String listFeed(String id) { return FEED + "playlist_id=" + id; }

    /** The page of the channel that a feed belongs to, or "" (a playlist). */
    static String channelPage(String feed) {
        String c = PathFinder.query(feed, "channel_id");
        return CHANNEL.matcher(c).matches() ? "https://www.youtube.com/channel/" + c : "";
    }

    /**
     * The feed of the channel that a page is about, or "". Only what the page says about itself counts: its feed link, its canonical
     * address, og:url. The scripts name other channels too, so an id found there proves nothing.
     */
    static String feedIn(String html, String pageUrl) {
        for (String a : FeedDiscovery.alternates(html, pageUrl)) { String f = feedOf(a); if (!f.isEmpty()) return f; }
        Matcher m = TAG.matcher(html == null ? "" : html);
        while (m.find()) {
            String tag = m.group(), rel = Sanitizer.attr(tag, "rel"), prop = Sanitizer.attr(tag, "property"), at = "";
            if ("canonical".equalsIgnoreCase(rel)) at = Sanitizer.attr(tag, "href");
            else if ("og:url".equalsIgnoreCase(prop)) at = Sanitizer.attr(tag, "content");
            if (at == null || at.isEmpty()) continue;
            at = Sanitizer.decode(at.trim());
            String f = PathFinder.isYouTube(at) && CHANNEL_PATH.matcher(PathFinder.pathOf(at)).matches() ? feedOf(at) : "";
            if (!f.isEmpty()) return f;
        }
        return "";
    }

    /** Is this YouTube's question about cookies, which stands in place of the page in the EU? Ask only when the page names no channel. */
    static boolean consent(String html) { return html != null && html.toLowerCase(Locale.ROOT).contains("consent.youtube.com"); }

    /** The name after the @ of a channel address, or "". */
    static String handle(String url) {
        if (!PathFinder.isYouTube(url)) return "";
        Matcher m = HANDLE_PATH.matcher(PathFinder.pathOf(url));
        if (!m.matches()) return "";
        try { return java.net.URLDecoder.decode(m.group(1).replace("+", "%2B"), "UTF-8"); } catch (Exception e) { return ""; }
    }

    // ---- The official API, only with the reader's own free key. Each request costs 1 of the 10,000 units a day. ----

    static String channelRequest(String handle) { return PathFinder.YT_API + "channels?part=id&forHandle=" + PathFinder.enc("@" + handle); }

    /** The feed of the channel in a channels answer, or "". */
    static String parseChannel(String json) {
        try {
            List<Object> items = Json.list(Json.obj(Json.parse(json)).get("items"));
            String id = items == null || items.isEmpty() ? "" : Json.str(Json.obj(items.get(0)), "id");
            return CHANNEL.matcher(id).matches() ? channelFeed(id) : "";
        } catch (RuntimeException e) { return ""; }
    }

    /** The request for the newest videos of a feed, or "" when the address is no YouTube feed. The uploads of channel UCx are the playlist UUx. */
    static String videosRequest(String feed) {
        if (!feed.startsWith(FEED)) return "";
        String c = PathFinder.query(feed, "channel_id"), l = CHANNEL.matcher(c).matches() ? "UU" + c.substring(2) : PathFinder.query(feed, "playlist_id");
        return LIST.matcher(l).matches() ? PathFinder.YT_API + "playlistItems?part=snippet,contentDetails&maxResults=15&playlistId=" + l : "";
    }

    /** The videos of a playlistItems answer, as the feed would give them. */
    static FeedParser.Feed parseVideos(String json, String feed) throws FeedParser.FeedException {
        List<Object> items = null;
        try { Map<String, Object> o = Json.obj(Json.parse(json)); if (o != null) items = Json.list(o.get("items")); } catch (RuntimeException ignored) { }
        if (items == null) throw new FeedParser.FeedException("YouTube's answer could not be read");
        FeedParser.Feed out = new FeedParser.Feed();
        for (Object x : items) {
            Map<String, Object> it = Json.obj(x), sn = it == null ? null : Json.obj(it.get("snippet")), cd = it == null ? null : Json.obj(it.get("contentDetails"));
            String id = Json.str(cd, "videoId"), when = Json.str(cd, "videoPublishedAt");
            if (sn == null || when.isEmpty()) continue; // a private or deleted video has no date
            FeedParser.Item i = new FeedParser.Item();
            i.link = PathFinder.watchUrl(id);
            if (PathFinder.videoId(i.link).isEmpty()) continue;
            i.title = Json.str(sn, "title").replace("&", "&amp;").replace("<", "&lt;"); // plain text here, HTML in a feed
            i.body = Json.str(sn, "description").replace("&", "&amp;").replace("<", "&lt;");
            i.published = FeedParser.date(when);
            i.author = FeedParser.author(Json.str(sn, "videoOwnerChannelTitle"));
            if (out.title.isEmpty() && feed.contains("channel_id=")) out.title = i.author;
            FeedParser.add(out, i, feed);
        }
        FeedParser.finish(out);
        return out;
    }

    /** The other key the same video may be stored under: the feed calls a Short /shorts/x, the API calls every video watch?v=x. "" for anything else. */
    static String twinKey(String key) {
        String w = "l:youtube.com/watch?v=", s = "l:youtube.com/shorts/";
        String id = key.startsWith(w) ? key.substring(w.length()) : key.startsWith(s) ? key.substring(s.length()) : "";
        return id.matches("[A-Za-z0-9_-]{11}") ? (key.startsWith(w) ? s : w) + id : "";
    }

    /** What Sources says while the feed does not answer. */
    static String away(String why) {
        Matcher m = Pattern.compile("HTTP \\d{3}").matcher(why == null ? "" : why);
        return "YouTube's feed is not answering" + (m.find() ? " (" + m.group() + ")" : "") + "; trying again later";
    }
}
