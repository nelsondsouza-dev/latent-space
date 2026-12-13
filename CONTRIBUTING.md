# Contributing to Latent Space

A useful contribution starts with something another person can reproduce. For a wrong rank, include the comparison link. For a broken interaction, tell us which word you picked, what you changed and what you expected to stay put.

- **Found an interesting relationship?** Follow [the research guide](RESEARCH.md). A public proposal needs no code changes. Keep private notes in your browser.
- **Found a vulnerability?** Use [private reporting](SECURITY.md).
- **Changing code?** Fork the repository, branch from current `main` and keep the pull request focused. Discuss changes to data formats, model selection, dependencies or hosting in an issue first.

## Get a working map

Use Bun 1.4.4. In a fresh clone, the following commands create synthetic data. Skip the three fixture commands if you already have a real export.

```sh
cd web
bun install --frozen-lockfile --ignore-scripts
bun run fake-data
cp -n public/data/fake/models.json public/data/
cp -n public/data/fake/words.json public/data/
bun run dev
```

The fixtures exercise rendering and file formats. They cannot validate research conclusions or real puzzle routes. No model download, GPU, account or deployment access is needed for the standard checks.

## Test your change

From the repository root, use Python 3.12 and Poetry 2.3.2 for the pipeline. The browser tests use Node.js 22.12+ and a pinned Chromium build. Run the browser install once and after Playwright upgrades.

```sh
poetry -C pipeline install --no-root
poetry -C pipeline run ruff check .
poetry -C pipeline run ruff format --check .
poetry -C pipeline run python -m pytest -q
(cd web && bun run install:ui)
(cd web && bun run typecheck && bun run lint && bun test && bun run build && bun run test:ui)
```

For the full check, install Gitleaks 8.30.1 and pip-audit 2.10.1 on your PATH. Run the following in Bash on Linux with Git, GNU grep, binutils and gzip. The check evaluates committed files. Replace `origin/main` with `upstream/main` if your fork uses an upstream remote.

```sh
scripts/gate.sh origin/main
```

Optionally enable the local push check with `git config core.hooksPath .githooks`. Set `GATE_BASE=upstream/main` when pushing if needed. Review hook changes before running them. GitHub checks the proposed merge independently.

## What reviewers look for

- **Correctness.** Add a failing example for a bug and a test for the fix. Check error and empty states. Keep observable behaviour outside the change intact.
- **Interface.** Follow the [browser and design checks](design-gate/README.md). Show the changed task on a narrow phone and desktop. Include before and after screenshots for visible changes. Explain how a user interrupts motion or recovers from mistakes. Describe anything you could not verify.
- **Evidence.** Report the word direction, model, layer, data edition and cutoff. Distinguish an unavailable measurement from a word outside the top ten. Map distances are approximate. Use the original neighbour lists for claims.
- **Scope and cost.** Explain any new dependency and the alternative you considered. The site serves static assets. Keep bundle budgets and release checks intact. An exception needs a reason and an expiry date.
- **Privacy.** Use a GitHub-provided no-reply email in Git. Check all commits before pushing. Exclude local instructions, private conversations, personal paths, credentials, model weights and generated data. The first push to a public fork is already public.

## Review and merge

Use a short title that describes the change. Include the test commands and outcomes. A maintainer reviews external contributions, including workflow and dependency changes, before allowing fork workflows to run. Follow the [code of conduct](CODE_OF_CONDUCT.md) in issues and reviews.

Resolve review threads, bring the branch up to date with `main` and wait for the required checks. The repository owner reviews the final changes and is the only person who can squash-merge into `main`. A successful pull request does not deploy the site. Release checks use real data and a [design review](design-gate/README.md) for the exact web tree.

Submit only work you have permission to share under the [project licences](README.md#licence). Credit third-party material and preserve its licence notices.
