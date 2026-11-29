## Stash Reader 1.23: pinch to change the text size

**What changed**
- Put two fingers on the screen and move them apart to make the text bigger, or together to make it smaller. It works in the Feed, the Stash, Topics and an open page.
- The size goes from 70% to 170% in steps of 10, the same as **A−** and **A+** in Settings, which show the new number afterwards. The size is saved when you lift your fingers and stays after a restart.
- The line at the top of the screen stays at the top while the text grows or shrinks, so you do not lose your place.
- One finger works as before: scroll, tap links, select text, swipe a Feed card right to keep or left for less. A pinch never counts as a swipe, and the page itself never zooms.

**Try on the phone**
1. In the Feed, pinch apart slowly: the text should grow in a few steps. Pinch together: it shrinks.
2. Open an article halfway down, pinch: the paragraph you were reading should stay in view.
3. Check that a pinch on a Feed card does not keep or drop it, and that a wide code block or table still scrolls sideways with one finger.
4. Open Sources, Settings: Text size shows the size you pinched to.

**Known limits**
- Not tested on a phone. Automated tests only check the size steps and limits; how the pinch feels, and whether it fights with scrolling or selection, can only be checked on the phone.
- Two fingers moving together up or down may also scroll a little while you pinch.
- Database stays at version 20.
