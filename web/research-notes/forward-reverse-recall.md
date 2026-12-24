[The preceding notes](/research-notes/competing-facts) examined how large language models choose a wrong name, respond to competing information, and change answers when the question or evidence changes. This update describes two development experiments that investigate different parts of that problem. The first examines whether an instruction-tuned reader can learn to abstain when its answer is unreliable. The second measures how a small synthetic language model retrieves a relation in reverse, and tests a separate readout of its frozen weights.

Both experiments retain their original stopping criteria. The abstention training and the initial synthetic reversal experiments failed the required criteria for promotion. The following static weight measurements are exploratory diagnostics. The two reserved evaluation domains (the cold domains) remain sealed and have been excluded from training and evaluation.

## Learning to decline an unreliable answer

I ran a development experiment using an OLMo 2 7B Instruct checkpoint and a low-rank adapter on its attention projections. The goal was to improve answer selection while maintaining usable coverage and preserving the ability to recall facts under forced-answer prompting.

The data contained 4,800 previously studied factual questions. I separated them by normalized title and reference person into 3,200 training questions, 800 development questions and 800 screening questions. These are development and screening sets drawn from previously used domains. Transfer to independent, reserved domains remains untested, and their data were excluded.

An initial supervised fine-tuning (SFT) pass taught the adapter to give a previously generated correct answer or decline under an optional-answer prompt. Before adapter training, the base checkpoint answered 730 of the 3,200 training questions correctly under forced-answer prompting. Of those, 695 met the negative-log-probability cutoff and supplied answer labels. Another 849 examples supplied refusal labels. Group Relative Policy Optimization (GRPO) then used the same adapter for 800 updates and 25,600 sampled rollouts. The model was rewarded for correct responses, penalized for wrong or invalid attempts, and received zero answer utility for abstention. The training also included a penalty for low attempt coverage.

On each 800-question split, the frozen gate required 15–75% optional-answer coverage, at most 5% invalid responses, positive utility that exceeded the base optional-answer condition, forced-answer correctness no more than five percentage points below the base checkpoint, and utility at least as high as the matched-coverage baseline selected by generated-token negative log probability.

## Higher precision, lower coverage

The table shows the number of correct responses divided by the number of attempted responses. Each evaluation split contains 800 questions.

<table>
<caption>Correct responses among attempted responses, except where specified. Each split contains 800 questions.</caption>
<thead><tr><th scope="col">Measurement</th><th scope="col">Development</th><th scope="col">Screening</th></tr></thead>
<tbody>
<tr><th scope="row">Base optional answers</th><td>102/254<br>(40.2%)</td><td>107/252<br>(42.5%)</td></tr>
<tr><th scope="row">After supervised fine-tuning</th><td>136/208<br>(65.4%)</td><td>128/210<br>(61.0%)</td></tr>
<tr><th scope="row">Final GRPO adapter</th><td>53/60<br>(88.3%)</td><td>44/55<br>(80.0%)</td></tr>
<tr><th scope="row">Base confidence ranking, matched coverage</th><td>58/60<br>(96.7%)</td><td>53/55<br>(96.4%)</td></tr>
<tr><th scope="row">Final optional-answer coverage</th><td>7.50%</td><td>6.875%</td></tr>
<tr><th scope="row">Forced correctness, before → after (of 800)</th><td>176 → 197</td><td>185 → 212</td></tr>
</tbody>
</table>

The adapter improved forced-answer correctness on both sets. Its optional-answer precision also increased, while its answer coverage fell below the prespecified 15% minimum on both evaluation splits. At the same final attempt count, ranking the base checkpoint’s generated answers by summed negative log probability produced more correct responses on both splits.

With utility +1 for a correct answer, −2 for an incorrect or invalid attempt, and zero for abstention, the final adapter achieved +39 and +22 on the two splits. The matched-confidence comparator achieved +54 and +49.

This is a failed selective-abstention gate. The original deployment criteria still apply. The confidence comparator needs forced generation and access to generated-token probabilities; it is a matched-coverage selection benchmark, with different operational costs from optional generation.

A retrospective inspection of the reinforcement samples found that 2,453 of 3,200 training groups sampled only refusals. This included 266 of the 730 training prompts with initially correct forced answers. The findings are consistent with a reward and coverage trade-off, but one training trace is insufficient to identify its cause. The trained adapter remains research evidence only. The two cold domains were kept outside training and evaluation.

## A controlled reversal experiment

This failure has a name. Berglund and colleagues called it the [reversal curse](https://arxiv.org/abs/2309.12288) in 2023: a model trained on “A is B” does not automatically learn “B is A”. They showed it by fine-tuning large models. This experiment looks for the same failure in a small model trained from scratch, where every fact and its position can be controlled.

To examine retrieval of the same relation in opposite directions, I used a causal language model with approximately 146 million parameters and a 32,000-token vocabulary, trained on synthetic relations with known forward and inverse answers. A typical abstract relation has the form

```text
Forward: subject → object
Reverse: object → subject
```

The question is whether the model can recover the associated subject when it has seen the forward relationship but has received no inverse example for that particular association.

The model was trained in two related development regimes, Stage 1 and Stage 1b. Both used the same initialization seed and relation design, with different fact counts and training exposure regimes. These runs therefore provide related observations rather than independent replications. The required broader training gates failed.

At the decision checkpoint in each regime, the two forward-only groups had 128 correct forward answers each and zero correct reverse answers across the combined 256 queries. A separate set of 128 practiced associations with both directions in training remained correct in both directions.

<table>
<caption>Unrestricted generation at the decision checkpoint in each development regime.</caption>
<thead><tr><th scope="col">Final unrestricted generation</th><th scope="col">Stage 1</th><th scope="col">Stage 1b</th></tr></thead>
<tbody>
<tr><th scope="row">Forward-only associations, forward query</th><td>256/256</td><td>256/256</td></tr>
<tr><th scope="row">Forward-only associations, reverse query</th><td>0/256</td><td>0/256</td></tr>
<tr><th scope="row">Practiced associations, reverse query</th><td>128/128</td><td>128/128</td></tr>
</tbody>
</table>

On Stage 1b, a separate privileged diagnostic restricted the comparison to the eight known subjects in each appropriate category and group. The true subject ranked first for 18 and 17 of the two sets of 128, or 35 of 256 overall. A uniform eight-way expectation is 32 of 256. This is a constrained rank comparison; the model's unrestricted reverse-generation accuracy was zero.

## The answer-position confound

The original synthetic task included an important exposure imbalance. Each of the 256 required forward-only subject IDs appeared in Stage 1b as an input entity 16 times per epoch. None appeared in the final answer position during training.

Across five epochs and 1,280 reverse-generation attempts, the model never emitted any of those 256 IDs as its answer. In the final epoch it guessed a practiced reverse subject from the right category on 177 of 256 questions, and a practiced subject from another category on 46 more.

This pattern identifies an answer-position confound. A token occurring as a subject can still appear as a next-token prediction earlier in a causal training sequence. Its absence here concerns the final answer slot specifically. The direct reversal experiment cannot separate failure to learn an association, failure to invert it, and a learned restriction on which tokens are produced as answers. The next test balances final answer exposure by construction.

## A separate readout of the frozen weights

After direct reversal failed, I tested whether a deterministic weight readout could recover the missing subject IDs. The selector receives the queried object ID and frozen model tensors. It does not provide the model with a question, category, candidate list or reference subject. It ranks the full vocabulary, excluding the identical queried ID because the synthetic associations use distinct subject and object IDs.

The attention value and output projections are often written as V and O. Their product, combined with the input normalization gain, is a linear map of an input embedding into output coordinates. I compared a sum of these maps across all 12 attention blocks with an exploratory first-block-only variant.

For the whitened readout, the original and projected embedding tables are centered, rescaled to equal average variance and whitened using their average covariance with a small regularizer. Candidate subjects are ranked by similarity between their projected representation and the queried object's embedding.

This is a static weight computation. It omits attention routing, contextual activations, nonlinear feedforward layers and normal autoregressive decoding.

<table>
<caption>Full-vocabulary static readout on 256 forward-only facts per regime. Columns give first-choice correctness.</caption>
<thead><tr><th scope="col">Full-vocabulary static readout, 256 forward-only facts</th><th scope="col">Stage 1 first choice</th><th scope="col">Stage 1b first choice</th></tr></thead>
<tbody>
<tr><th scope="row">Centered embedding cosine</th><td>0/256</td><td>0/256</td></tr>
<tr><th scope="row">Whitened sum of all 12 attention-block projections</th><td>2/256</td><td>7/256</td></tr>
<tr><th scope="row">Whitened first-block OV projection</th><td>14/256</td><td>159/256</td></tr>
<tr><th scope="row">First-block OV without whitening</th><td>5/256</td><td>51/256</td></tr>
<tr><th scope="row">Other checkpoint&#x27;s first-block projection, local embeddings</th><td>4/256</td><td>71/256</td></tr>
<tr><th scope="row">Wrong orientation, cyclic head or coordinate reassignment</th><td>0/256</td><td>0/256</td></tr>
</tbody>
</table>

The first-block readout had a median rank of 156 on Stage 1 and 1 on Stage 1b. Its Stage 1b top-32 inclusion was 229/256. The layer-specific comparison followed the observed failure of the original all-block readout. Its 159 successes are post-hoc evidence from one checkpoint and the result is much weaker on the other.

The substitution also had a large cost on already learned facts. Applying the first-block readout unconditionally to all 384 reverse questions in Stage 1b recovered the 159 previously missing names, but lost 120 of 128 correct practiced answers. Stage 1 lost all 128 practiced correct answers. Unrestricted answer replacement fails as a general correction policy. A separate readout of correct names also does not establish the model's ordinary generation mechanism.

## Reconstructing the initial projection

The first-block result motivated a second exploratory test. I fixed its comparison before grading, after observing the earlier readout results. I held the trained embedding table fixed and replaced the readout's value and output matrices with a reconstruction of their initialization using the original architecture and seed 152401.

<table>
<caption>Stage 1b first-block readout under initialization controls. First-choice counts are out of 256.</caption>
<thead><tr><th scope="col">Stage 1b first-block readout</th><th scope="col">First choice / 256</th><th scope="col">Median rank</th></tr></thead>
<tbody>
<tr><th scope="row">Trained value and output matrices</th><td>159</td><td>1</td></tr>
<tr><th scope="row">Reconstructed initial value and output matrices, initial gain</th><td>109</td><td>2</td></tr>
<tr><th scope="row">Reconstructed initial matrices, trained gain</th><td>107</td><td>2</td></tr>
<tr><th scope="row">Reconstructed initial value matrix only</th><td>159</td><td>1</td></tr>
<tr><th scope="row">Reconstructed initial output matrix only</th><td>115</td><td>2</td></tr>
<tr><th scope="row">Reconstructed matrices after output-coordinate shift</th><td>0</td><td>15,349</td></tr>
<tr><th scope="row">Three unrelated seeds</th><td>0 each</td><td>See below</td></tr>
</tbody>
</table>

The median rank for the three unrelated seeds ranged from 14,657.5 to 15,598.5. On Stage 1, replacement by the reconstructed initial projection reduced the first-choice recovery count from 14 to three of 256. The Stage 1b native and reconstructed readouts shared 100 exact hits, with nine reconstruction-only and 59 native-only successes. Reconstructing the value matrix alone retained 159 total successes, 141 of which matched the trained readout’s successes. These counts support an alignment hypothesis between the trained embeddings and the particular initial projection coordinates. The untrained projection in isolation has no demonstrated factual storage capacity.

The reconstruction has no saved hash of the original initial tensors, and it used a different PyTorch build from the training run. The trained embeddings also developed while the model's weights evolved. Whitening changes with the chosen projection. Independent initialization, training with a frozen initial projection and alternative geometric controls are needed before inferring where the factual association is stored or whether the normal model uses this relation.

## Next test: balance answer exposure and change the requested role

The 72-run A100 twin-world experiment is the next test of the answer-position explanation and role binding.

In these artificial worlds every eligible identifier occurs equally often in source and answer positions for the relevant roles. Two forward-only relations share the same object vocabulary yet require different reverse partners. A third relation controls exposure to reverse wording without revealing either tested inverse relation. Matched worlds exchange the two role labels while preserving token counts, positional statistics and the role-masked training stream. The reverse question stays identical across the two worlds, and its correct answer changes.

The frozen experiment contains three independent seeds, two role assignments, two unrelated-practice assignments and six model-training configurations, yielding 72 runs. The configurations include ordinary causal language-model training, a first-block adjoint OV intervention, an any-order masked-token objective, and a role-conditioned relation-operator objective with dense and identity controls.

The primary endpoint requires correct unrestricted generation of both reverse partners across both matched worlds. Each seed and crossover assignment must satisfy the same prespecified rule, including forward and practiced fact retention and a background perplexity bound. Static readouts and normal autoregressive answers are recorded separately.

The A100 batch was underway when this note was prepared. Outcome claims are reserved until the complete batch has finished and the frozen scoring and audit have been replayed. Both independent cold domains remain sealed.

## What the experiments establish

The abstention adapter improved forced-answer correctness while failing its selective-answering rule. In the synthetic reversal study, the trained network recalled forward associations accurately while its reverse generation failed under an answer-position imbalance. A post-hoc static weight readout recovered some missing subjects on one checkpoint, and the original initialization's reconstructed coordinates retained part of that result with the trained embeddings.

These measured observations motivate independent tests of calibrated abstention, answer-position exposure, and role-sensitive retrieval. Robust generalization to real factual associations, a causal localization of knowledge and a general-purpose retrieval intervention remain open research questions.

<h2 id="glossary">Glossary</h2>

<dl class="research-glossary">
<dt>Large language model (LLM)</dt>
<dd>A neural network trained to predict tokens from text.</dd>
<dt>SFT (supervised fine-tuning)</dt>
<dd>Training a model or adapter on example responses with target labels.</dd>
<dt>GRPO (Group Relative Policy Optimization)</dt>
<dd>A reinforcement learning procedure comparing multiple sampled responses to the same prompt and updating the response policy.</dd>
<dt>LoRA adapter</dt>
<dd>A low-rank trainable parameter update while retaining the base-model weights.</dd>
<dt>Coverage</dt>
<dd>The share of evaluated questions on which the model attempts an answer.</dd>
<dt>Summed negative log probability (sum NLL)</dt>
<dd>The summed negative log probabilities of generated tokens, used here to rank already produced answers by confidence.</dd>
<dt>Autoregressive generation</dt>
<dd>The normal sequence-generation process that predicts each next token from the preceding context.</dd>
<dt>OV projection</dt>
<dd>A product of an attention block&#x27;s output and value projection matrices.</dd>
<dt>Whitening</dt>
<dd>A linear transformation using a covariance matrix to reduce the influence of correlated coordinate directions.</dd>
<dt>Twin worlds</dt>
<dd>Matched synthetic datasets that exchange the role assignment so that the same reverse question must have a different correct answer.</dd>
<dt>Forced-answer recall</dt>
<dd>The proportion of questions answered correctly when a response is required.</dd>
<dt>Reserved or cold domain</dt>
<dd>A domain excluded from training and development evaluation, reserved for a future independent test.</dd>
</dl>

This note reports exploratory local development studies and synthetic experiments with pinned model checkpoints. Independent external replication and transfer to the reserved evaluation domains are pending.

<a class="notes-action" href="https://x.com/nelsondsouzaa">Follow the research on X</a>
<a class="notes-action secondary" href="/research-notes/">Back to Research</a>
