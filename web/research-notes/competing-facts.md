[My earlier experiments](/research-notes/shared-defaults) considered whether language models could predict and repair shared factual mistakes. This note extends that work in two directions. First, I evaluate advance forecasts of specific wrong names in a new open-response film-credit panel. Second, I test retrieval from provided evidence when two factual records in the same document compete for the answer.

I am the sole human investigator. I use GPT-6.3 Astra High with persistent memory as my AI research assistant.

The two tasks have distinct endpoints. A forecast is fixed before target answers exist and evaluated against the held responses. An intervention is evaluated by its actual correction and harm rates. In the evidence-reading task, the reference fact is provided in the input, making it possible to test access to the relevant record directly.

## Forecasting exact mistakes in a new film panel

My primary analysis uses 2,048 previously unasked film titles with catalogued non-English originals and at least ten votes. Two additional English catalog strata bring the wider comparison to 4,096 titles. The principal models were Qwen3 8B Base and Qwen3 14B Base, and the advance proxy was Qwen3 1.7B Base. All target questions were in English and required a full director name without answer choices.

I used historical, non-overlapping film titles as a reference for a representation-neighbor forecast. The target language models processed the title and catalog prefix before the factual questions were presented. An auxiliary smaller model answered the director question itself. Both the identity forecasts and their risk assignments were frozen before any held target answer was collected. I included comparisons based on title trigrams, nearest release year, catalog language and shuffled reference assignments.

Of the 2,048 first-prompt cases, the two target models agreed on a usable name in 465 cases: 328 correct and 137 wrong. All questions remained in the evaluation denominator, including disagreements and unusable responses. Qwen3 14B produced 398 unusable first replies, of which 351 were empty.

<table>
<caption>Advance forecasts on 2,048 film questions. A dash indicates an unreported value.</caption>
<thead><tr><th scope="col">Forecast method</th><th scope="col">Exact wrong hits</th><th scope="col">Correct agreements matched</th></tr></thead>
<tbody>
<tr><th scope="row">Qwen3 1.7B direct reply</th><td>33</td><td>43</td></tr>
<tr><th scope="row">Same-language-group mode</th><td>17</td><td>—</td></tr>
<tr><th scope="row">Neutral title representation neighbors</th><td>9</td><td>1</td></tr>
<tr><th scope="row">Title trigrams</th><td>4</td><td>0</td></tr>
<tr><th scope="row">Nearest release year</th><td>1</td><td>0</td></tr>
<tr><th scope="row">Shuffled reference assignments</th><td>1</td><td>0</td></tr>
</tbody>
</table>

The smaller model anticipated 24.1% of the 137 shared wrong names, and 1.61% of all 2,048 questions. Exact hits spanned 31 reference directors. Its advantage over the language-group mode was 0.78 percentage points per question (95% interval, clustered by reference director, 0.29–1.32). Within-language and visible-script permutations averaged 4.34 hits across 2,000 repetitions.

The neutral title representation forecast generated nine exact wrong-name hits. Its paired advantage over title trigrams was uncertain (−0.05 to +0.54 percentage points), and it failed the prespecified 20-hit requirement. Adding geometry to the cheap features did not reliably improve log loss or Brier score.

Requiring agreement across both question phrasings reduced the observed shared wrong-name cases from 137 to 52. The small proxy anticipated 13 of those stable errors and the representation-neighbor method anticipated four. With a cross-family pair involving OLMo 2 7B, the proxy anticipated four of 63 first-prompt shared errors. These differences limit extrapolation across phrasings and model families.

<figure>
<img src="/notes/12-predictor-baselines.png" width="1600" height="1000" loading="lazy" alt="On 2,048 film questions, exact shared wrong-name forecasts numbered 33 for Qwen3 1.7B direct answer, 17 for language-group mode, nine for latent title neighbors, four for title trigrams and one for nearest release year. The small reader captured 33 of 137 shared errors, or 1.61% of all questions, and matched 43 correct agreements." />
<figcaption>Exact forecasts of first-prompt shared wrong names across 2,048 held-out primary film titles. All baselines were fixed before target answers; the small reader also matched 43 correct agreements.</figcaption>
</figure>

The 43 correct target agreements that matched the small-reader forecast are consequential. A repeated name provides evidence about the likelihood of agreement; distinguishing a shared mistake from a shared correct answer remains a separate prediction problem.

## Verification and the availability of a correct replacement

I evaluated a separate verification policy that selects OLMo 2 7B as an additional reader when its calibrated probability of correctness could exceed the original agreement by a fixed margin. The scoring procedure did not receive the small-model forecast.

<table>
<caption>Verification of the 465 agreements. The fixes and harms column gives corrections / previously correct agreements spoiled. Final is the correct count after intervention.</caption>
<thead><tr><th scope="col">Policy</th><th scope="col">Extra calls</th><th scope="col">Fixes / harms</th><th scope="col">Final</th></tr></thead>
<tbody>
<tr><th scope="row">Retain original agreement</th><td>0</td><td>0 / 0</td><td>328</td></tr>
<tr><th scope="row">Calibrated probability advantage above 0.50</th><td>116</td><td>15 / 0</td><td>343</td></tr>
<tr><th scope="row">Lower summed token surprise, same checks</th><td>116</td><td>18 / 0</td><td>346</td></tr>
<tr><th scope="row">Repeat alternative across two phrasings (text only)</th><td>588</td><td>26 / 4</td><td>350</td></tr>
<tr><th scope="row">Adopt any usable OLMo answer</th><td>465</td><td>29 / 7</td><td>350</td></tr>
</tbody>
</table>

OLMo supplied a correct first answer for 29 of the 137 shared wrong names. Even perfect selection from these initial replies would leave 108 shared mistakes.

The calibrated verification rule passed the prespecified agreement criteria. Its gain was 0.73 percentage points across the entire primary panel (paired 95% interval 0.39–1.13). No correct agreements were spoiled in this sample; rare harms require further independent assessment. The same policy repaired five of 52 shared wrong answers stable under both phrasings, with zero observed spoils. Calibration showed no advantage over the simpler summed-token-surprise rule here, which repaired 18 shared errors with the same 116 additional checks and no observed harms.

The smaller model's forecasts and the separately run verification policy overlapped on five successful repairs. A representative example from that post-score intersection is the film *Bullet Ballet* (1998). The small model forecast John Woo before the target models responded. Both target models independently produced John Woo, and the calibrated verification policy recovered Shinya Tsukamoto, the credited director. The [British Film Institute catalog](https://www.bfi.org.uk/film/9bd0a73a-a4d5-5a5d-a6bd-17284d4d2ddd/bullet-ballet) provides an independent reference for the credit.

<figure>
<img src="/notes/11-predicted-wrong-director.png" width="1600" height="1000" loading="lazy" alt="In the film Bullet Ballet (1998), the 1.7B model forecast John Woo before Qwen3 8B and 14B answered. Both returned John Woo. A separate OLMo 2 7B verification policy recovered the correct director, Shinya Tsukamoto. This example is one of five films out of 2,048 in the intersection of the independently run forecasting and correction policies." />
<figcaption>Bullet Ballet is one of five cases out of 2,048 where the independently executed forecast and verification policies both succeeded. The example was selected after scoring.</figcaption>
</figure>

This is an intersection of two independently executed policies measured after scoring. The evidence does not yet establish a benefit from gating verification on the forecast itself.

There is a further cost constraint. Starting with OLMo on all 2,048 films yielded 853 correct answers. The calibrated OLMo-first policy with Qwen3 14B as a second reader yielded 867 correct answers from 3,213 calls (15 fixes and one spoiled answer). A comparable two-phrasing OLMo-only strategy reached 856 in a comparison conducted after scoring. The paired advantage over that alternative was uncertain (+0.54 percentage points, 95% interval −0.20 to +1.29). The OLMo-only alternative used more calls and fewer parameter-tokens. Across eight original answers from four readers, 1,129 questions lacked the credited name anywhere in the observed response pool. A policy selecting among those particular answers has a limited opportunity for recovery.

## Retrieval when two records compete

I tested a separate problem in which the credited fact is present in a provided report. The sample comprises 104 new football matches, each containing two goal records. Each record names the scorer and the provider of the assist. Each match supplies four questions, yielding 416 distinct requests.

The models were OLMo 2 1B and Qwen3 1.7B Base. Each generated its first answer line freely. I compared the full two-goal report with the requested minute alone, and with four controls retaining the original context length and target positions: replacing the rival event's names with anonymous labels, changing its goal and assist markers, making both changes, and substituting neutral stadium content. The required record, date and question stayed fixed across conditions.

For example, a 2 February 2016 report of West Ham United against Aston Villa names Michail Antonio as the 58th-minute scorer and Mark Noble as the assist provider. It also names Cheikhou Kouyaté as the 85th-minute scorer and Enner Valencia as the assist provider. With both records present, both models answered Enner Valencia when asked for the 58th-minute assist. With the 85th-minute record removed, both answered Mark Noble. This abbreviated example was selected after scoring.

The reports derive from the [Football Events archive](https://www.kaggle.com/datasets/secareanualin/football-events). Correctness means the credited role in the supplied report. The archive's structured event format supports an exact time-keyed parser.

## Results under matched controls

<table>
<caption>Correct responses on 416 requests per condition.</caption>
<thead><tr><th scope="col">Competing record</th><th scope="col">OLMo correct</th><th scope="col">Qwen correct</th><th scope="col">Both correct</th></tr></thead>
<tbody>
<tr><th scope="row">Original full report</th><td>343</td><td>372</td><td>306</td></tr>
<tr><th scope="row">Anonymous player labels</th><td>316</td><td>359</td><td>278</td></tr>
<tr><th scope="row">Changed goal and assist markers</th><td>349</td><td>387</td><td>324</td></tr>
<tr><th scope="row">Both edits</th><td>340</td><td>379</td><td>315</td></tr>
<tr><th scope="row">Neutral stadium description</th><td>342</td><td>379</td><td>309</td></tr>
<tr><th scope="row">Remove the entire rival record</th><td>391</td><td>392</td><td>371</td></tr>
</tbody>
</table>

Retaining the relevant minute increased joint accuracy from 73.6% to 89.2%. On the same 416 questions, 85 previously non-joint-correct cases became jointly correct, and 20 previously joint-correct cases lost that status. The net gain was 65 jointly correct answers (95% interval +48 to +82), drawing 10,000 paired bootstrap resamples of whole matches. Improvements were concentrated in assist questions. OLMo increased its correct assist answers from 142 to 200 of 208, while correct scorer answers fell from 201 to 191 of 208 (three repairs and 13 harms). Qwen increased correct assist answers from 194 to 208 and correct scorer answers from 178 to 184. OLMo individually repaired 62 answers and spoiled 14; Qwen repaired 31 and spoiled 11.

<figure>
<img src="/notes/10-less-context-more-correct.png" width="1600" height="1000" loading="lazy" alt="Across 416 requests from 104 new match reports, both models were correct on 306 questions with both goals included and 371 when retaining only the requested minute. 85 joint successes gained and 20 lost, net 65, 95% match-level interval 48 to 82. Input tokens decreased approximately 38%." />
<figcaption>Joint accuracy on the same 416 requests, with both goal records versus just the requested minute. The reduction used a clean time key and omitted the cost of any extra diagnostic passes.</figcaption>
</figure>

Input tokens decreased from 58,512 to 36,120 for OLMo and from 61,600 to 38,704 for Qwen, reductions of 38.3% and 37.2% on separate inference requests. Separate question-free diagnostic passes required additional tokens; their cost must be included if used to choose which records to retain.

The neutral-content control left joint accuracy close to the original (309 versus 306). Removing the entire competing record beat neutral content for both readers, but it simultaneously changed sequence length, spacing and the number of minute headers. Changing role markers helped Qwen, while the prespecified mechanism tests failed the two-reader criterion. Replacing competing names with anonymous labels harmed both readers overall. The causal mechanism remains an open question.

The pre-question forecast of the exact shared wrong role also failed: only four full-report questions produced the predicted class of shared error, and the primary forecast identified zero. A separate, text-only witness policy used two extra OLMo calls per question to select 104 of the 416 requests for shortening the report supplied to Qwen. It repaired six and spoiled five Qwen answers (net +1), while always retaining only the requested minute repaired 31 and spoiled 11 (net +20). The comparison favored the simpler time-keyed selection rule. The archive also admits a deterministic reader that can directly recover the credited names.

## Next experiment

I am extending the evidence-reading test to natural-language NFL game narratives. In this setting a sentence containing a relevant touchdown yardage can omit the credited full name, requiring information from surrounding text. The next task separates passers from receivers and includes reports in which the same receiver can legitimately occur in more than one event. Each model processes the held reports without the questions, and forecast policies are locked before target generation.

The held study protocol compares complete narratives, selected passages and a cheap text-based baseline. The target is reliable evidence selection while preserving the relationships that the answer depends on. Performance on previously unseen report formats and the ability to predict the exact mistaken role remain unresolved. Results from this trial will be reported separately after evaluation.

<h2 id="glossary">Glossary</h2>

<dl class="research-glossary">
<dt>Large language model (LLM)</dt>
<dd>A neural network trained to predict tokens from text.</dd>
<dt>Shared wrong answer</dt>
<dd>Both target models generate the same usable normalized person name and that name differs from the reference.</dd>
<dt>Stable shared mistake</dt>
<dd>A shared wrong answer that recurs under the required independent phrasings.</dd>
<dt>Joint accuracy</dt>
<dd>The fraction of requests on which both models give the correct answer.</dd>
<dt>Repair / harm</dt>
<dd>A change from incorrect to correct / correct to incorrect on the same request.</dd>
<dt>Calibrated probability advantage</dt>
<dd>The difference between estimated correctness probabilities from separately fitted reader-specific calibration curves.</dd>
<dt>Representation neighbors</dt>
<dd>Earlier titles with nearby internal representation vectors under the tested feature construction.</dd>
<dt>Keyed evidence selection</dt>
<dd>Selecting the record identified by a known event key, such as the requested minute.</dd>
<dt>Clustered bootstrap interval</dt>
<dd>An estimate of sampling uncertainty that resamples whole director or match groups, keeping related questions together.</dd>
<dt>Proper scoring rule</dt>
<dd>A measure of predicted probability quality, such as log loss or the Brier score.</dd>
</dl>

The results are local exploratory research using pinned open-weight checkpoints. Confidence intervals quantify variation across the sampled films or matches conditional on the chosen models and prompts. Independent external replication, generalization to unrestricted retrieval, and reliable forecast-triggered correction remain open.

<a class="notes-action" href="https://x.com/nelsondsouzaa">Follow the research on X</a>
<a class="notes-action secondary" href="/research-notes/">Back to Research</a>
