This report extends [our earlier controlled relay experiments](/research-notes/shared-ai-mistakes) to real-world factual questions about books and music. We evaluate three separate outcomes: whether a small model can forecast the specific wrong name two larger language models (LLMs) will produce before either is queried, whether a change in the factual cue changes the answer, and whether a verification policy recovers the correct fact while preserving existing correct responses.

## Open-response forecasting on book titles

We reserved 3,584 book titles and cross-checked title and author metadata across two book catalogs. The target language models, Qwen3 8B Base and Qwen3 14B Base, generated author names without a list of candidate answers. We defined a stable shared error as an identical normalized wrong author name under two differently worded questions for each of the two target models.

Both readers were stably correct for 514 titles and stably wrong for 182. An auxiliary Qwen3 1.7B Base model generated its own answer in advance of either target request. Predictions were frozen before collecting target responses and replayed without access to the labels or target outputs.

<table>
<caption>Exact shared wrong-author forecasts over 3,584 book titles</caption>
<thead><tr><th scope="col">Advance prediction</th><th scope="col">Exact hits</th><th scope="col">Questions evaluated</th></tr></thead>
<tbody>
<tr><th scope="row">Small reader, first valid direct response</th><td>70</td><td>3,584</td></tr>
<tr><th scope="row">Small reader, credit-field completion</th><td>50</td><td>3,584</td></tr>
<tr><th scope="row">Most frequent alternative field guess within title-length band</th><td>12</td><td>3,584</td></tr>
<tr><th scope="row">Credit-field guesses rotated within title-length band</th><td>4</td><td>3,584</td></tr>
</tbody>
</table>

The direct small-reader forecast named 70 of 182 stable shared errors (38.5%), spanning 43 distinct wrong names. Over the entire set the exact-hit rate was 70 of 3,584 (1.95%). Additionally, the same forecast agreed with 114 stable correct target answers. Its agreement with a target answer alone therefore provides insufficient grounds to reject that answer.

A title-only hidden-state predictor trained on earlier film errors placed 32 shared errors in its top 716 ranked titles. A fixed hash ranking placed 43 in the same budget. The representation method did not demonstrate an incremental benefit over the simple comparisons on this test.

## Controlled removal of the song title

We examined 1,618 previously unqueried song credits, with a primary subset of 1,331 charted titles from 494 artists. The primary subset excluded competing recordings by different artists known to the two catalogs. The reference records were derived from a US Hot 100 chart archive and cross-checked against a recording catalog. Coverage gaps, alias resolution and shared upstream catalog errors remain possible.

We tested Qwen3 8B Base, Qwen3 14B Base and OLMo 2 7B using open-response generation. Questions contained a title, chart year and requested artist field. The two Qwen models were the principal pair in the following comparisons. We crossed two field labels, “Artist” and “Singer,” with the presence or absence of the word “solo.” Responses were normalized to names, including group names and mononyms. Rejected or unusable responses stayed in the denominators.

<table>
<caption>Correct answers per LLM, out of 1,331 per condition</caption>
<thead><tr><th scope="col">Prompt</th><th scope="col">Qwen3 8B</th><th scope="col">Qwen3 14B</th></tr></thead>
<tbody>
<tr><th scope="row">Artist</th><td>92</td><td>206</td></tr>
<tr><th scope="row">Singer</th><td>91</td><td>187</td></tr>
<tr><th scope="row">Solo + Artist</th><td>99</td><td>210</td></tr>
<tr><th scope="row">Solo + Singer</th><td>96</td><td>190</td></tr>
</tbody>
</table>

<table>
<caption>Pair-level outcomes, out of 1,331 per condition</caption>
<thead><tr><th scope="col">Prompt</th><th scope="col">Both correct</th><th scope="col">Same wrong</th><th scope="col">At least one unusable</th></tr></thead>
<tbody>
<tr><th scope="row">Artist</th><td>89</td><td>209</td><td>42</td></tr>
<tr><th scope="row">Singer</th><td>84</td><td>74</td><td>522</td></tr>
<tr><th scope="row">Solo + Artist</th><td>89</td><td>77</td><td>188</td></tr>
<tr><th scope="row">Solo + Singer</th><td>85</td><td>72</td><td>436</td></tr>
</tbody>
</table>

A separate comparison removed the song title while retaining the same year and answer field. Among the 257 usable Qwen3 14B title-present responses that exactly matched the corresponding blank-title answer, every response was incorrect. This is an observed conditional result in the selected song-credit sample. It supports investigating cue-independent default answers. Identifying a neural circuit and establishing the reliability of blank-title agreement in other domains remain open questions.

## Distinguishing a decline in shared errors from recovery

In the Artist condition, adding “solo” reduced the number of identical wrong responses from 209 to 77. Tracking the original 209 cases individually gives the following outcomes:

- 45 still produced the same wrong name across the two readers.
- 110 produced different responses.
- 54 yielded at least one unusable response.
- Zero became jointly correct.

The intervention also created 32 new shared errors in other cases. Joint correctness remained at 89 questions. Pooling over the two fields, the observed shared-error rate declined by 5.03 percentage points (artist-clustered 95% bootstrap interval 3.73–6.34 points). Joint accuracy changed by only +0.04 percentage points (artist-clustered 95% interval −0.24 to +0.30). The frequency of unusable replies changed substantially, and the observed decrease was smaller among questions with usable replies in every condition. Lower agreement on an incorrect name therefore gives insufficient evidence of improved factual recovery.

We also evaluated the small-reader advance predictor on this panel. It named 27 of 209 original shared errors (12.9% of the errors, or 2.03% of all 1,331 questions). A same-year rotation of its guesses named 19. The paired advantage over this control was 0.60 percentage points, with an artist-clustered 95% interval of −0.16 to +1.43. It failed the prespecified joint criterion. Adding a neutral title representation to the behavioral forecast did not reliably improve both proper scoring rules.

## Verification and generation-level intervention

We investigated post-generation error detection and recovery separately from advance prediction.

A secondary routing comparison on the song panel started with OLMo 2 7B and used Qwen3 14B as an additional reader. On the same check budget, preferring lower summed token surprise repaired 51 answers and spoiled eight, raising correct first-reader decisions from 254 to 297 of 1,331. A more conservative calibrated rule repaired 14, spoiled zero and raised the count to 268. These comparisons used token probabilities, required 1,082 extra calls and followed a failed format screen. They are exploratory evidence for an independently held-out routing trial. The next held-out trial must estimate the harm rate.

We also tested an intervention at generation time. We partially subtracted each token's score under an otherwise matched blank-cue prompt from its score under the original factual question. On 941 previously studied development items spanning books, film series and racing starting positions, the lighter intervention corrected nine initial mistakes and spoiled four correct answers. Only five of its correct replacements were new to the observed response pool. The stronger intervention corrected 20 and spoiled 29. Neither setting met the prespecified development criterion, and no held-out evaluation followed.

## Interpretation and next experiment

The data suggest that specific wrong names can sometimes be anticipated from a smaller model's behavior, and that certain factual queries elicit responses similar to those produced in the absence of the identifying title. These observations are domain-dependent. The tested hidden-state features have not demonstrated a reliable improvement over behavior, lexical or historical controls, and the tested suppression intervention has not established reliable factual recovery.

The next experiment uses 4,096 distinct film titles, separate historical reference titles and a separate calibration cohort. Each target model receives only the title to construct a neutral representation. Neighbors in its representation space are used to predict a wrong director before asking either target the factual question. Title-based, release-year and language/script-matched comparisons will test whether the representation provides additional predictive information. The protocol fixes the forecasts before either target receives a director question. Results from the new response set will be reported separately after evaluation.

The proposal separates three outcomes: forecast quality over every evaluated title, exact identification of shared wrong names, and the net benefit and cost of any later verification. A meaningful advance requires improvement over the strongest applicable control, evidence of transfer and explicit accounting for correct responses spoiled.

## References and limitations

Music metadata sources include the [historical Billboard Hot 100 chart archive](https://github.com/mhollingshead/billboard-hot-100) and the [Spotify Tracks Dataset](https://huggingface.co/datasets/khushimalviya/spotify-tracks-dataset). Catalog snapshots, inclusion criteria and model checkpoints were fixed locally before evaluation. The catalogs may share upstream errors.
The results come from exploratory local experiments with pinned open-weight readers. Independent external replication and generalisation to a reliable factual retrieval method remain open.

<h2 id="glossary">Glossary</h2>

<dl class="research-glossary">
<dt>Large language model (LLM)</dt>
<dd>A neural network trained to predict tokens from text. A token can be a word, part of a word or punctuation.</dd>
<dt>Shared error</dt>
<dd>The same usable normalized wrong name from two readers for an item. In the book stability test, the agreement must recur under both phrasings for both readers. The music table uses agreement within each individual cue and field condition.</dd>
<dt>Exact-hit rate</dt>
<dd>Matching the actual shared wrong name among all evaluated questions. Conditional recall among known shared errors uses a different denominator.</dd>
<dt>Joint recovery</dt>
<dd>Both readers move from the same incorrect name to the correct answer on that exact item.</dd>
<dt>Harm</dt>
<dd>A previously correct answer becomes incorrect after an intervention.</dd>
<dt>Summed token surprise</dt>
<dd>The negative sum of log probabilities assigned to the observed generated tokens. This is available after generation and requires access to model probabilities.</dd>
<dt>Held-out cohort</dt>
<dd>A set of examples kept separate from the work used to choose a method and its settings.</dd>
<dt>Neutral title representation</dt>
<dd>A numerical representation obtained by processing a title without the factual question. Similarity between representations can be used to retrieve earlier titles.</dd>
<dt>Artist-clustered bootstrap interval</dt>
<dd>An estimate of sampling uncertainty calculated by repeatedly resampling whole reference-artist groups, keeping related observations together.</dd>
<dt>Proper scoring rule</dt>
<dd>A measure of the quality of predicted probabilities that rewards accurate probabilities, such as log loss or the Brier score.</dd>
<dt>Routing policy</dt>
<dd>A rule that decides when to use another LLM’s response to replace a first answer.</dd>
</dl>


<a class="notes-action" href="https://x.com/nelsondsouzaa">Follow the research on X</a>
<a class="notes-action secondary" href="/research-notes/">Back to Research</a>
