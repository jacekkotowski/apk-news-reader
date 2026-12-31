package pl.stashreader;

import java.io.IOException;

/**
 * Finds the feed for whatever address was typed, and says plainly why when there is none. A server that does not answer is not
 * the same as a page without a feed. No Android imports: the network comes in as {@link Web}.
 */
final class SourceFinder {
    private SourceFinder() {}
    private static final int MAX_REQUESTS = 9;

    interface Web { byte[] get(String url) throws IOException; }

    /** Either feed, or error for the reader. */
    static final class Found {
        final String feed, error;
        private Found(String feed, String error) { this.feed = feed; this.error = error; }
    }
    private static Found feed(String url) { return new Found(url, ""); }
    private static Found error(String text) { return new Found("", text); }

    /** key: the reader has a YouTube API key, so the API may be asked when YouTube's pages or feeds do not help. */
    static Found find(String input, Web web, boolean key) {
        String s = input == null ? "" : input.trim();
        if (s.matches("@[\\p{L}\\p{N}._-]{3,30}")) s = "https://www.youtube.com/" + s;
        String url = FeedDiscovery.normalizeInput(s);
        if (url.isEmpty()) return error("That is not a web address. Try something like example.com/blog");
        return PathFinder.isYouTube(url) ? youtube(url, web, key) : page(url, web);
    }

    // ---- YouTube ----

    private static Found youtube(String url, Web web, boolean key) {
        if (!PathFinder.videoId(url).isEmpty()) return error("That is one video. Open its channel in YouTube and paste the channel's address, like youtube.com/@name.");
        String named = YouTube.feedOf(url);
        if (!named.isEmpty()) return named(named, web, key);
        String why = "", html = "";
        try {
            html = PageText.decode(web.get(url), null);
            String f = YouTube.feedIn(html, url);
            if (!f.isEmpty()) return feed(f); // the channel's own page says so; whether the feed answers just now does not matter
        } catch (IOException e) { why = String.valueOf(e.getMessage()); }
        String handle = YouTube.handle(url);
        if (key && !handle.isEmpty()) {
            try {
                String f = YouTube.parseChannel(PageText.decode(web.get(YouTube.channelRequest(handle)), null));
                if (!f.isEmpty()) return feed(f);
            } catch (IOException ignored) { /* what the page said is the better answer */ }
        }
        if (!why.isEmpty()) return error("YouTube could not be opened: " + why + ". Try again later.");
        if (YouTube.consent(html)) return error("YouTube asked about cookies and did not show the channel. Open the channel in a browser, press more, Share channel, Copy channel ID, and paste youtube.com/channel/ with that ID after it.");
        return error("YouTube showed no channel at that address. Check the name, or paste the address of the channel's own page.");
    }

    /** The address has the id in it. A wrong id and a feed server that is down give the same answer, so the channel's page decides. */
    private static Found named(String feed, Web web, boolean key) {
        String why;
        try { FeedParser.parse(web.get(feed), feed); return feed(feed); }
        catch (FeedParser.FeedException e) { why = e.getMessage(); }
        catch (IOException e) { why = String.valueOf(e.getMessage()); }
        String page = YouTube.channelPage(feed);
        try { if (!page.isEmpty() && YouTube.feedIn(PageText.decode(web.get(page), null), page).equals(feed)) return feed(feed); }
        catch (IOException ignored) { /* not confirmed */ }
        if (key) try { if (!YouTube.parseVideos(PageText.decode(web.get(YouTube.videosRequest(feed)), null), feed).items.isEmpty()) return feed(feed); }
        catch (IOException | FeedParser.FeedException ignored) { /* not confirmed */ }
        return error("YouTube did not give this feed (" + why + "). Its feeds are often away for an hour or more: check the address, then try again later.");
    }

    // ---- Every other site ----

    private static Found page(String url, Web web) {
        byte[] first;
        try { first = web.get(url); } catch (IOException e) { return error("Could not open that address: " + e.getMessage()); }
        try { FeedParser.parse(first, url); return feed(url); }
        catch (FeedParser.FeedException notFeed) { /* a page: look for the feed it names */ }
        int requests = 1;
        String away = "";
        for (String cand : FeedDiscovery.alternates(PageText.decode(first, null), url)) {
            if (requests++ >= MAX_REQUESTS) break;
            try { FeedParser.parse(web.get(cand), cand); return feed(cand); }
            catch (FeedParser.FeedException e) { /* the next one */ }
            catch (IOException e) {
                if (away.isEmpty()) away = "The page names a feed, but it did not answer: " + e.getMessage() + ". Try again later. The feed is " + cand;
                if (limited(e)) return error(away);
            }
        }
        for (String cand : FeedDiscovery.commonGuesses(url)) {
            if (requests++ >= MAX_REQUESTS) break;
            try { FeedParser.parse(web.get(cand), cand); return feed(cand); }
            catch (FeedParser.FeedException e) { /* the next one */ }
            catch (IOException e) { if (limited(e)) return error(away.isEmpty() ? "The site asked us to slow down (HTTP 429) before a feed was found. Try again in an hour." : away); }
        }
        return error(away.isEmpty() ? "No feed found on that page. Look for an RSS link on the site and add that address." : away);
    }

    private static boolean limited(IOException e) { return String.valueOf(e.getMessage()).contains("HTTP 429"); }
}
