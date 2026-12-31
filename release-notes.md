## Stash Reader 1.30: YouTube channels are found, also when YouTube is away

**Adding a source**
- Paste a YouTube channel in any form: `youtube.com/@name`, a link from Share with `?si=`, `/channel/`, `/c/`, `/user/`, a playlist, or only `@name`.
- YouTube's feeds are often away for an hour or more. The app used to say "No feed found" then. Now it adds the channel and says that the videos will come later.
- For other sites it tells apart: the page names no feed, or it names one that does not answer right now.
- If YouTube shows its question about cookies in place of the channel, the app says so and what to do.

**Refreshing**
- With your free YouTube key in Settings (the one for learning paths), the videos also come while the feeds are away. Without a key nothing changes: they come with a later refresh.
- Sources says "YouTube's feed is not answering" in place of a bare error number.

**A new address**
- The project is now called `apk-stash-reader` on GitHub. The app's name, your Stash, the cards and your sources stay as they are.

**Known limits**
- Not tested on a phone. The answers of YouTube's API were tested with a file written by hand, not with a live key.
- One video is not a source: paste its channel.
