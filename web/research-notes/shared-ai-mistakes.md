## A stable shared error

> Dubai finished just after Calgary.

I put that sentence into a fictional relay record containing three other years and asked two open-weight base LLMs who won. Both named Dubai under two equivalent question wordings. Calgary was the winner. The research question is whether I can predict this specific shared mistake before asking, understand why it happens, and repair the answer without damaging already correct responses.

<figure>
<img src="/notes/02-one-shared-mistake.png" width="1600" height="1000" loading="lazy" alt="The Dubai and Calgary example. Shared wrong winners fell from 72 of 128 to 6 of 128 after rewording, but only one was fully repaired for both models." />
<figcaption>The separate matched wording comparison held names, dates, positions and distractors fixed, with 128 fictional worlds per condition.</figcaption>
</figure>

Both models picked the wrong winner in 72 of 128 “finished just after” cases and 6 of 128 “was slower than” cases. Only one of the original 72 became correct for both models under both questions. The evaluation needs to track each exact error and each harmed answer, even when the headline rate improves.

Shared mistakes are common beyond this example. [Kim and colleagues (2025)](https://arxiv.org/abs/2506.07962) compared over 350 language models and found that, on one leaderboard, two models that were both wrong gave the same wrong answer 60% of the time. This note asks whether one exact shared mistake can be predicted and repaired.

## Counterfactual decoding with four queries

I ask who won and who lost. I then reverse every race relation in the document, preserving the names, and ask both questions again. For each token in the full vocabulary, the decoder takes its highest next-token probability across those four prompts and shortlists the two largest peaks.

For each shortlisted token, the decoder computes the following contrast in log probabilities and chooses the larger score for the original winner. The signs are reversed as appropriate for the complementary questions.

<div class="notes-equation" aria-label="Original winner log probability minus original loser log probability minus reversed winner log probability plus reversed loser log probability">
<code>original winner − original loser</code>
<code>− reversed winner + reversed loser</code>
</div>

A fixed preference for a city cancels in the difference. The shortlist can still be biased, and a consistent misinterpretation can survive. An external component must supply valid counterfactual statements and complementary questions. The method uses four question continuations across two document prefills for each decision.

## The first held-out results

I froze the relay protocol on 21 December 2026 (lock ID `fe773bac`) before collecting responses, then tested on 96 fresh fictional race worlds. Each LLM made 6,144 next-token decisions, with single-token city names. The decoder received no candidate names or answer key. All outputs, including tokens outside the correct pair, counted toward accuracy.

<figure>
<img src="/notes/03-model-accuracy.png" width="1600" height="1000" loading="lazy" alt="Qwen3 1.7B rose from 66.4% to 97.0%, OLMo 2 1B from 50.4% to 76.2%, Pythia 1.4B from 31.1% to 36.3%, and Qwen3 0.6B from 51.2% to 51.1%." />
<figcaption>Direct next-token accuracy and the four-question contrast. All four readers are shown.</figcaption>
</figure>

<table>
<caption>Correct decisions out of 6,144</caption>
<thead><tr><th scope="col">Model</th><th scope="col">Direct</th><th scope="col">Contrast</th></tr></thead>
<tbody>
<tr><th scope="row">Qwen3 1.7B Base</th><td>4,079 (66.4%)</td><td>5,960 (97.0%)</td></tr>
<tr><th scope="row">OLMo 2 1B</th><td>3,096 (50.4%)</td><td>4,682 (76.2%)</td></tr>
<tr><th scope="row">Pythia 1.4B</th><td>1,909 (31.1%)</td><td>2,228 (36.3%)</td></tr>
<tr><th scope="row">Qwen3 0.6B Base</th><td>3,146 (51.2%)</td><td>3,140 (51.1%)</td></tr>
</tbody>
</table>

The prespecified cross-model threshold failed: Qwen3 0.6B did not improve overall. Pythia often failed to shortlist the relevant pair. For LLMs that cannot identify the relevant names, the contrast has little information to work with.

## Stable joint recovery and newly introduced errors

There were 3,072 distinct question cases, each with two phrasings (6,144 decisions per model). I define a stable shared error as the case where Qwen3 1.7B and OLMo 2 1B both choose the same wrong city under both phrasings.

<figure>
<img src="/notes/04-shared-mistakes.png" width="1600" height="1000" loading="lazy" alt="Of 530 initial shared mistakes, 318 were fully repaired, 207 partly correct, 4 remained shared mistakes and 1 was another failure. Eight new shared errors raised the final count to twelve." />
<figcaption>318 of 530 original shared errors were fully repaired (60.0%, 95% world-level bootstrap interval 55.6–64.3%).</figcaption>
</figure>

Shared stable errors fell from 530 to 12, including eight newly created shared errors. Of the original 530, 318 were fully repaired, 207 became partly correct, four remained stable shared errors and one was another failure. Across the primary pair, 204 previously stable correct cases lost that status. These outcomes matter when considering automatic use of the intervention.

## Can I forecast mistakes before asking?

My aim is to predict a particular wrong answer before asking the target model. The intervention above uses four questions to try to repair the answer. It does not yet demonstrate advance prediction of a mistake. I’m pursuing that question separately, comparing forecasts based on internal representations with simpler baselines.

## Experimental scope and limitations

These are controlled, fictional records with deliberately narrow grammar and single-token answers. A deterministic parser given their rules could answer perfectly. The primary metric was complete-vocabulary top-one next-token accuracy (the fraction of decisions for which the highest-ranked token matched the reference answer). The benchmark is exploratory, and generalisation to natural factual retrieval and independent replication remain open.

Intervals describe variation over the sampled worlds, conditional on these model families and templates. They do not measure uncertainty about the models or tasks that might generalise. The four-query approach also incurs additional inference cost and introduced failures. The next tests look at larger readers and new types of relationships, including loans and sales.

<h2 id="glossary">Glossary</h2>

<dl class="research-glossary">
<dt>Large language model (LLM)</dt>
<dd>A neural network trained to predict tokens from text. A token can be a word, part of a word or punctuation.</dd>
<dt>Latent representation</dt>
<dd>A numerical representation learned by a neural network. The Latent Space word map projects high-dimensional representations into three dimensions.</dd>
<dt>Factual retrieval</dt>
<dd>Producing a fact from a supplied record or from the model’s learned parameters.</dd>
<dt>Next-token probability</dt>
<dd>The probability a model assigns to each possible following token. Taking the natural logarithm gives its log probability.</dd>
<dt>Counterfactual intervention</dt>
<dd>A deliberate change to an input fact while holding other parts of the record fixed, allowing comparison of the resulting predictions.</dd>
<dt>Decoder</dt>
<dd>A rule for selecting an answer from the model’s scores. The usual top-one decoder picks the token with the highest probability.</dd>
<dt>Held-out test</dt>
<dd>Examples kept separate while selecting a method, used to evaluate it after its rules have been fixed.</dd>
<dt>Stable shared error and stable joint recovery</dt>
<dd>A stable shared error requires both LLMs to select the same wrong city under both question phrasings. Joint recovery requires both LLMs to select the right city on both phrasings for that original error.</dd>
<dt>World-level bootstrap confidence interval</dt>
<dd>An estimate of uncertainty from repeatedly resampling whole fictional worlds, keeping all their related observations together.</dd>
<dt>Baseline</dt>
<dd>A reference method against which an experimental method is compared, such as direct next-token selection.</dd>
</dl>

## Help me find the next failure

If two LLMs make the same mistake, I’d love a reproducible example. Include the complete prompt, model identifiers, the correct answer, the wrong answers and a small control that changes what the model should say. I’ll use fresh test batches to explore such cases.

<a class="notes-action" href="https://x.com/nelsondsouzaa">Follow the research on X</a>
<a class="notes-action secondary" href="/research-notes/">Back to Research</a>
