# Design gate

A release artifact is built only when the design of the exact `web/` tree being shipped has been reviewed and passed.
`scripts/artifact.sh <commit> <out-dir>` refuses unless `design-gate/<hash>.md` exists and its first line is `PASS`,
where `<hash>` is `git rev-parse <commit>:web`. Preview builds (`--preview`) need no record: the review looks at the preview.

## On every pull request

The required **Public repository gate** runs Chromium against a production build. See [local setup](../CONTRIBUTING.md#test-your-change). A missing browser or a page that never becomes usable fails the check.

| Check | What blocks the change |
| --- | --- |
| Four pages in both themes at 320×568, 568×320, 390×844, 768×1024 and 1440×900 | Horizontal overflow, a missing or incorrect current tab, clipped, overlapping or obstructed header controls, header targets below 44×44 CSS pixels, or header movement between settled themes |
| Rendered contrast | Text below 4.5:1 or measured icons, focus outlines and control edges below 3:1. The DOM check estimates layered surfaces. Inspect gradients, glass and canvas content on the preview. |
| Input and feedback | Blocked zoom, small mobile text inputs, broken Tab focus in the toolbar, or failure to return focus after dismissing About or How to play with Escape |
| Common control transitions | An active transition on all properties, layout changes such as width or padding, ease-in, duration over 300 ms, or spatial transitions under reduced motion |
| Accessibility | Serious or critical axe findings on the narrow phone and desktop in either theme |
| Page interactions | Failure to clear a missed search, board displacement after a Journey model change, failure to select a Compare neighbour or open and close a Learnings investigation |

The touch runs request reduced motion. Desktop uses a mouse and normal motion. A deliberately broken page verifies detection of contrast, layout, zoom, navigation, target size, mobile input and transition defects. Keyboard and recovery checks run on the built pages. CI adapts synthetic rows in memory to exercise the game and study screens. Only a real export can verify the research and puzzles.

The Map check loads 512 points to keep software rendering responsive. It checks the full position file size before sampling. Run `bun run test:ui --full-map` in `web/` after a real-data build for the complete scene. Inspect rendering quality and performance on the actual preview.

## Independent preview review

Use [RPDC’s 52 Design Principles](https://rpdc.xiaohongshu.com/52-design-principles) to review the changed task. Record the relevant evidence and tradeoffs. A useful example is whether changing models keeps the same word selected and shows what changed.

| Try this | Look for |
| --- | --- |
| Start with a fresh session and name the next action | One clear priority, familiar labels and controls, related information grouped together. Show advanced choices when needed. |
| Repeat the task with touch, keyboard and zoom | Reachable targets, visible focus, readable type, consistent spacing and no dependence on hover. Check that the virtual keyboard leaves the next action reachable. |
| Slow the connection, mistype a word, go back and retry | Immediate feedback, a clear distinction between missing data and a measured result, preserved progress and a way to recover. |
| Repeat, reverse and interrupt the interaction | A menu opens from its trigger. A moving control follows the latest input without jumping. Press feedback is subtle. Test rapid changes and check for dropped frames on a slower device. |
| Turn off motion and repeat | The outcome is still clear. Keyboard actions respond immediately. Check focus, transitions, springs and canvas motion separately. |

For motion, apply Emil Kowalski’s [You Don’t Need Animations](https://emilkowal.ski/ui/you-dont-need-animations) to decide whether a frequent action benefits from movement. Use [Great Animations](https://emilkowal.ski/ui/great-animations) to judge timing, easing, continuity and interruption. Prefer transforms and opacity for movement. The 300 ms limit above is a project rule for control feedback. A map transition or celebration can take longer when it explains a change or marks a rare event. Show why, how it can be interrupted and what happens under reduced motion.

- Reviewed on the preview deployment of the commit, at three form factors: desktop, tablet (portrait and landscape) and phone (portrait and landscape).
- Check readability, interaction feedback, keyboard access and motion across the supported viewport sizes.
- Stress tests at every form factor: the longest words and model names in every place they can appear, long routes, every dialog and end state, the layer slider at its first and last step, loading and failure states, keyboard focus, touch target size, reduced motion.
- The reviewer is not the author of the change.
- Defects block. Ideas for new features do not; they go to the backlog.

## The record

`design-gate/<hash>.md`:

```
PASS
commit: <commit reviewed>
preview: <preview version id>
date: <UTC date>
reviewed: Map, Journey, Compare and Learnings at desktop, tablet, phone
task: before, after and why
interaction: keyboard, touch, focus, errors and recovery
motion: purpose, interruption, reduced motion and any longer sequences
defects found and fixed: <list, or none>
not tested: <list, or none>
```

A tree that fails gets no record. Fix, deploy the new preview, review again.
