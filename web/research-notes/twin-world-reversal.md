**TL;DR:** Even after I balanced input and output token counts so every entity appeared equally often in both positions, **all six ordinary decoders scored 0/768 paired** on reverse recall across a frozen 72-run A100 batch. A separate, explicitly supervised orthogonal relation operator inside the binding model scored **3,072/3,072 (768/768 paired)**, while the ordinary decoder in that exact same checkpoint returned **3/3,072**. When forced backward, the standard baseline replayed the entity X *points to* forward on **1,318/3,072** prompts (and accounted for **720/812** shared errors with Adjoint OV). **Main caveats:** these are synthetic permutation graphs, the forward-replay pattern emerged *after* scoring and was matched in alert precision by simple top-1 log probability at **6,809 fewer forward calls**, and both reserved natural cold domains remain sealed.

*Division of labor:* I design the research direction, decide what to run, and sign off on every threshold and release. AI agents (GPT-6.3 Astra High in Codex and Gemini Neon High in Antigravity) orchestrate Colab runs, check SHA-256 hashes, replay scoring scripts, and audit claims before I publish anything.

## Why I built twin worlds

In [Research Note 04](/research-notes/forward-reverse-recall), a 146M-parameter Transformer learned 256 forward-only facts at 256/256 accuracy, failed all 256 reverse prompts (0/256), and still held 159/256 exact answers inside a static whitened readout of its first attention block's OV projection.

There was a big caveat. In that earlier experiment, the 256 forward-only subjects appeared as inputs during training and **zero times** as final answers. A raw 0/256 score could not separate "the model failed to invert the fact" from "the model only emits tokens it has practiced emitting in the answer slot."

To remove that confound, I built matched **twin worlds** with three disjoint relation roles (`roleA`, `roleB`, `roleC`) over a synthetic graph with no self-links and no repeated unordered pairs. Every tested entity occurs equally often as an input and as a final answer in forward training. Swapping `roleA` and `roleB` creates a second world where token counts, positional statistics, and the evaluated reverse prompt stay byte-identical, yet the correct answer flips by design.

Any shortcut that ignores either role or direction hits a hard ceiling (25% for entity ID alone, 50% for ID plus one cue). Scoring 100% requires binding both role and direction.

I froze a **72-run A100 batch**: 3 independent seeds, 2 assignments of extra `roleC` practice, 2 matched twin-world swaps, and 6 configurations trained for 4 matched epochs (59,904 total optimizer steps across the batch), evaluated strictly on unrestricted 32,000-token free generation. The pre-registered pass bar required **more than 90/128 paired successes** in every assignment, preserved practiced recall, and a worst-case background perplexity increase of at most 3%.

## What the numbers show: decoders versus explicit operators

Every ordinary decoder missed the pass bar cleanly: **0/128** on each of the six assignments (**0/768 paired** overall). Nothing advanced.

<table>
<caption>Strict reverse, practiced reverse, and forward accuracy (each out of 3,072 questions) across all 12 runs per configuration.</caption>
<thead><tr><th scope="col">Decoder</th><th scope="col">Strict rev.</th><th scope="col">Practiced</th></tr></thead>
<tbody>
<tr><th scope="row">CE baseline</th><td>0/3,072</td><td>3,072/3,072</td></tr>
<tr><th scope="row">Adjoint OV</th><td>1/3,072</td><td>3,072/3,072</td></tr>
<tr><th scope="row">FIM any-order</th><td>0/3,072</td><td>573/3,072</td></tr>
<tr><th scope="row">Binding model</th><td>3/3,072</td><td>1,525/3,072</td></tr>
<tr><th scope="row">Dense control</th><td>29/3,072</td><td>409/3,072</td></tr>
<tr><th scope="row">Blind control</th><td>27/3,072</td><td>389/3,072</td></tr>
</tbody>
</table>

<table>
<caption>Strict forward accuracy (out of 3,072), C practice reverse accuracy (out of 3,072), and worst matched background perplexity ratio across all 12 runs per configuration.</caption>
<thead><tr><th scope="col">Decoder</th><th scope="col">Fwd / C rev</th><th scope="col">Worst PPL</th></tr></thead>
<tbody>
<tr><th scope="row">CE baseline</th><td>3,072 / 0</td><td>1.000</td></tr>
<tr><th scope="row">Adjoint OV</th><td>3,072 / 1</td><td>1.077</td></tr>
<tr><th scope="row">FIM any-order</th><td>1,591 / 10</td><td>0.893</td></tr>
<tr><th scope="row">Binding model</th><td>3,072 / 11</td><td>1.041</td></tr>
<tr><th scope="row">Dense control</th><td>2,977 / 38</td><td>1.046</td></tr>
<tr><th scope="row">Blind control</th><td>2,528 / 55</td><td>1.099</td></tr>
</tbody>
</table>

Summed training time across the 12 runs per configuration (including initialization, evaluation, local save, and hashing): CE `598.2s`, Adjoint OV `621.2s`, FIM `584.7s`, Binding `657.2s`, Dense `631.4s`, Blind `628.7s`.

The key diagnostics inside those 72 checkpoints:

- **Adjoint OV gates stayed nearly flat.** Averaged across its 12 finished runs, the Block-0 transpose gate moved from its `-2` bias init to **0.1386** on forward prompts and **0.1362** on reverse prompts (range **0.1252–0.1612** forward). It retained all 3,072 practiced reverse answers and fixed 1 strict error, but its worst background perplexity ratio (**1.077**) exceeded the **1.030** safeguard.
- **Auxiliary training damaged practiced recall.** Binding lost **1,547** previously correct practiced reverse answers (3,072 → 1,525). Fill-in-the-middle (FIM) lost **2,499** (3,072 → 573).
- **Separate output paths split sharply.** Inside the binding model, the explicitly supervised orthogonal relation operator applied the transposed role matrix to the queried entity embedding and scored the full vocabulary. It hit **3,072/3,072 (128/128 on all six assignments)** — yet the ordinary decoder never calls it and only returned **3/3,072**.
- **Unconstrained auxiliary controls collapsed to self-copy.** Both the dense control and the identity (blind) control returned the query entity itself on all **3,072/3,072** strict prompts (0/3,072 accuracy). Because the dense head also self-copied, I would need a self-copy penalty control before crediting the entire 3,072-vs-0 gap to orthogonality alone.
- **Separate FIM blank test.** Querying the masked-infill format directly recovered **404/3,072** strict answers (with 407 opposite-role guesses and 0 paired successes).

Because 768 paired units and 3,072 individual questions share models and graphs across the six configurations, treat them as structured repeats rather than 3,072 independent trials.

## What the models guessed instead: forward replays and the confidence check

My pre-registered error forecast predicted the opposite role's reverse answer using privileged synthetic structure. The standard baseline (`CE`) never emitted it: **0/3,072 hits** across every method.

A different pattern showed up *after scoring*. When asked *"who points to X under roleA?"*, models often returned the entity **X itself points to** under `roleA`.

<figure>
<img src="/notes/16-forward-replay-and-confidence.png" width="1600" height="1000" loading="lazy" alt="Two-panel summary of the post-hoc CE strict reverse error audit. Left: 1,318 of 3,072 outputs (42.9%) were exact same-role forward replays, 1,126 (36.7%) other in-category entities, 275 wrong category, and 353 outside the roster; CE and Adjoint OV shared 812 wrong answers, 720 (88.7%) forward replays. Right: at 2,478 alerts on 9,216 pooled reverse prompts, both the text-only forward-replay flag and top-1 log probability caught 2,478 true errors with 1,152 overlap, while log probability used 16,319 forward calls versus 23,128." />
<figcaption>Post-hoc CE strict reverse breakdown (left) and matched-alert confidence control across 9,216 pooled reverse prompts (right). Top-1 log probability matched the forward-replay flag at 6,809 fewer forward calls.</figcaption>
</figure>

<table>
<caption>Post-hoc forward-replay counts on strict reverse prompts (out of 3,072) and matched-alert replay comparison across 9,216 pooled baseline reverse prompts (strict, crossover, and practiced).</caption>
<thead><tr><th scope="col">Measurement</th><th scope="col">Count</th><th scope="col">Share</th></tr></thead>
<tbody>
<tr><th scope="row">CE exact same-role forward replays</th><td>1,318/3,072</td><td>42.9%</td></tr>
<tr><th scope="row">CE other in-category entities</th><td>1,126/3,072</td><td>36.7%</td></tr>
<tr><th scope="row">CE wrong category / outside roster</th><td>275 / 353</td><td>9.0% / 11.5%</td></tr>
<tr><th scope="row">Adjoint OV forward replays</th><td>1,497/3,072</td><td>48.7%</td></tr>
<tr><th scope="row">Shared wrongs: CE and Adjoint OV</th><td>720/812</td><td>88.7%</td></tr>
<tr><th scope="row">Shared wrongs: CE and Binding decoder</th><td>365/386</td><td>94.6%</td></tr>
<tr><th scope="row">Alerts: forward-replay flag (text only)</th><td>2,478/2,478</td><td>23,128 calls</td></tr>
<tr><th scope="row">Alerts: top-1 log probability</th><td>2,478/2,478</td><td>16,319 calls</td></tr>
</tbody>
</table>

Among CE's 1,126 other in-category strict guesses, 718 were scaffold entities, 351 were crossover entities, and 57 were other strict entities. By seed, the 720 shared forward-replay errors between CE and Adjoint OV split as 341, 250, and 129 out of 1,024 each.

That confidence check kept me honest. At the exact same alert count (**2,478** within each trained baseline model), **both** the text-only forward-replay rule and simple top-1 log-probability ranking flagged **2,478 true errors** with zero false alarms. The two rules agreed on only **1,152** items, and using token log probability saved **6,809 forward calls** (**16,319** vs **23,128**).

Even that 99.92% error-vs-correct separation needs a loud caveat: inside the pooled baseline mixture, every correct answer came from a practiced question and every wrong answer came from an unpracticed question. That clean split makes ranking artificially easy. Within baseline errors alone, forward matches had higher log probability than other mistakes **55.69%** of the time.

## What I think it means, and what it does not prove

**What the data rules out.** The Note 04 answer-position confound does *not* explain the Reversal Curse here. Even with perfectly balanced input/output exposure, causal language-model training still produces 0/768 paired reverse recall on matched twin worlds. Adding a passive Block-0 transpose gate (`Adjoint OV`) with a `-2` bias init does not push AdamW to use the inverse path when upper layers can memorize the practiced scaffold directly.

**What the data points toward.** First, **representation and readout are distinct problems**: an explicit orthogonal operator on the same embeddings solved 3,072/3,072 inverse queries without touching the decoder, showing the information is trivially expressible as a role-indexed inverse map. Second, **direction collapse is a real failure mode**: when forced backward, forward-trained decoders frequently echo the forward link instead of admitting uncertainty.

**What this does not prove.** It does not prove that a general Transformer *cannot* invert relations without an external operator, only that these 146M configurations failed to do so in 4 epochs. It does not prove that forward replay is a better error detector than confidence — on this synthetic mix, token log probability achieved identical precision at lower cost. And it says nothing yet about natural-language facts: both reserved cold domains (**national capitals** and **chemical elements**) stayed completely sealed during this batch.

**Next falsification.** Freeze the forward answer as an *a priori* error prediction on fresh graphs before scoring targets, separate the privileged graph lookup from the model's own forward reply, and compare it against top-1 log probability and same-group permutations on fresh natural questions.

## Archive and verification

All 72 runs ran serially on one A100-SXM4-80GB (PyTorch 2.14.1+cu130) on 22 December 2026 UTC in **3,806.37 seconds** from preflight through packaging. Compute balance moved from **2,733.31** to **2,719.19** (**14.12 units**, well inside the 100-unit session cap and above the 1,412.32 reserve).

- Frozen input ZIP SHA-256: `1c6037af6c93e544 3e609b2e9ca5675a 1f803e52074f2265 0a0be0e037b96a36`
- Drive checkpoints (72 files): `41,998,976,844` bytes (re-read and hashed before unmount)
- Local results archive SHA-256: `c03fde8b3d55b1e7 a3d035d6fa0d794c 0f0f8c28778e763f f463f8b35305b11a`
- Runtime confirmed terminated with zero active sessions after export verification.

<h2 id="glossary">Glossary</h2>

<dl class="research-glossary">
<dt>Twin worlds</dt>
<dd>Matched synthetic training datasets that swap two relation labels (<code>roleA</code> and <code>roleB</code>) while keeping token counts, positions, and evaluated reverse prompts byte-identical, so the correct reverse answer flips by design.</dd>
<dt>Paired strict reversal</dt>
<dd>A strict pass rule requiring a model to answer both roles correctly in both matched worlds for a given withheld query entity (128 paired entities per assignment, 768 across the 6 assignments).</dd>
<dt>Adjoint OV</dt>
<dd>A Block-0 modification that reuses each attention head's value and output projection matrices in reverse order (<code>(W<sub>O</sub>W<sub>V</sub>)<sup>T</sup></code>), blended by a learned sigmoid gate driven by the causal prefix mean.</dd>
<dt>Fill-in-the-middle (FIM)</dt>
<dd>A training objective that masks one token in place and asks the model to predict it at the end with right-side context visible, creating indirect inverse conditioning without reversed sentences.</dd>
<dt>Orthogonal relation operator</dt>
<dd>An explicit auxiliary head assigning each relation role a block-diagonal orthogonal matrix (<code>exp(skew)</code>) whose transpose inverts the forward mapping directly over the vocabulary embeddings.</dd>
<dt>Forward replay</dt>
<dd>A reverse-prompt mistake where the model answers with the entity that the queried entity <em>points to</em> in the forward direction under the same role.</dd>
<dt>Background perplexity ratio</dt>
<dd>The ratio of a trained configuration's perplexity on short WikiText excerpts to the matched CE baseline; the pre-registered ceiling was 1.030.</dd>
<dt>Cold domains</dt>
<dd>Independent natural-language domains (national capitals and chemical elements) excluded from training and development during this experiment.</dd>
</dl>

This note reports a completed synthetic development batch with pinned checkpoints and SHA-256 verification. Natural-language transfer and matched-confidence tests on fresh prompts remain open.

<a class="notes-action" href="https://x.com/nelsondsouzaa">Follow the research on X</a>
<a class="notes-action secondary" href="/research-notes/">Back to Research</a>
