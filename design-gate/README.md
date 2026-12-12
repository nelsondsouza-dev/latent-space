# Design gate

A release artifact is built only when the design of the exact `web/` tree being shipped has been reviewed and passed.
`scripts/artifact.sh <commit> <out-dir>` refuses unless `design-gate/<hash>.md` exists and its first line is `PASS`,
where `<hash>` is `git rev-parse <commit>:web`. Preview builds (`--preview`) need no record: the review looks at the preview.

## The review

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
reviewed: explorer and journey at desktop, tablet, phone
defects found and fixed: <list, or none>
not tested: <list, or none>
```

A tree that fails gets no record. Fix, deploy the new preview, review again.
