## Stash Reader 1.26: a swipe left means "not this topic"

**What changed**
- **A swipe left no longer lowers the source.** It lowers the words of what you swiped and, with search by meaning on, cards close in meaning to it. So you can swipe away a model release from a source and still get its articles on AI orchestration.
- **What you keep still raises a source** ("↑ you keep" label), as before.
- **Cards you only scroll past no longer lower their source** either (they taught nothing else). Articles you read for a while without keeping still count a little in their favour.
- The "↓ you skip <source>" label no longer appears. "↓ you skip <author>" stays, for feeds that name authors.
- To get rid of a whole source, use Mute in Sources (it is offered when nothing from a source was kept in 30 days).

**Try on the phone**
1. Swipe left a few release-type cards from one source; keep one orchestration card from it.
2. Refresh: release-like cards should sink, orchestration cards from the same source should not.

**Known limits**
- Not tested on a phone. Checked by the PC tests (831 checks), including a release-versus-orchestration case from one source.
- A source lowered before 1.26 is no longer lowered after the update; nothing has to be reset.
- A surprise from a source you turned down three times is still not offered as a surprise (unchanged).
