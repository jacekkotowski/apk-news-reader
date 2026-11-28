## Stash Reader 1.21: Continue learning, a path that starts where you are

**What changed**
- In **Topics**, a topic that has a learning path now shows **Continue learning** instead of Make it again. The new path is built from what you did with the old one: 4 to 6 steps, a bit more advanced, without the basics you already know or did.
- You can say **why** you skip a step:
  - In **Topics**, tap the circle in front of a step: **Keep**, **Know it**, **Not for me**, **Too hard**.
  - In the **Feed**, swipe a "Next step" card left: the bar asks **Skipped. Why?** with the same three choices for 4 seconds. No answer is a plain skip. Ordinary Feed cards are not asked.
- What each choice does on the next path:
  - **Know it**: the path moves on past it.
  - **Not for me**: that resource never comes again, but it does not count as knowing it.
  - **Too hard**: the next path starts with a bridge step that explains the same idea another way.
  - **Keep**: counts as done.
  - Keeping other articles on the topic is interest, not mastery, so it never skips the basics.
- No page or video from an earlier path is offered again. The app checks this itself; it does not only ask Gemini.
- **Start over from the basics** (a small link under the button) still makes a path from zero. What you marked is kept for later.
- The path note now opens with a line like "Continues from your last path: 3 you knew, 2 done, 1 too hard." and ends with a "Before this path" list.

**Try on the phone**
1. Open **Topics**, pick a topic with a path. Tap the circle of two intro steps, choose **Know it**; on another step choose **Too hard**.
2. Press **Continue learning**. The new path should skip the intro material, start with a simpler bridge for the hard step, and repeat none of the old links. The line above the button says what it continued from.
3. In the Feed, swipe a "Next step" card left and pick a reason; the bar says what was noted.
4. Press **Start over from the basics** once: you should get an introductory path again.

**Known limits**
- Not tested on a phone. The tests use saved Gemini and YouTube answers from v1.20; Gemini's answer to the new "continue" request was not tried live.
- History starts with this version: steps skipped before 1.21 were already deleted when their path was remade, so the first Continue learning only knows what the current path shows.
- Database version 19 (one new table, `path_log`). Nothing existing is changed.
