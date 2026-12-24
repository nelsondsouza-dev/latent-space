# Third-party notices

Latent Space is licensed as described in the [README](README.md#licence). It uses the third-party material below, which keeps its own terms.

## WordNet 3.0

[`pipeline/words.py`](pipeline/words.py) reads WordNet 3.0 through NLTK to choose which words enter the vocabulary and to assign each word its category (the lexicographer file of its most frequent sense) and the other categories its senses fall in. The word list and layouts published here carry these categories.

The licence below is the `LICENSE` file inside the `wordnet` package of NLTK Data ([wordnet.zip](https://raw.githubusercontent.com/nltk/nltk_data/gh-pages/packages/corpora/wordnet.zip)), reproduced verbatim apart from trailing spaces. WordNet is from Princeton University: <https://wordnet.princeton.edu/>.

```text
WordNet Release 3.0

This software and database is being provided to you, the LICENSEE, by
Princeton University under the following license.  By obtaining, using
and/or copying this software and database, you agree that you have
read, understood, and will comply with these terms and conditions.:

Permission to use, copy, modify and distribute this software and
database and its documentation for any purpose and without fee or
royalty is hereby granted, provided that you agree to comply with
the following copyright notice and statements, including the disclaimer,
and that the same appear on ALL copies of the software, database and
documentation, including modifications that you make for internal
use or for distribution.

WordNet 3.0 Copyright 2006 by Princeton University.  All rights reserved.

THIS SOFTWARE AND DATABASE IS PROVIDED "AS IS" AND PRINCETON
UNIVERSITY MAKES NO REPRESENTATIONS OR WARRANTIES, EXPRESS OR
IMPLIED.  BY WAY OF EXAMPLE, BUT NOT LIMITATION, PRINCETON
UNIVERSITY MAKES NO REPRESENTATIONS OR WARRANTIES OF MERCHANT-
ABILITY OR FITNESS FOR ANY PARTICULAR PURPOSE OR THAT THE USE
OF THE LICENSED SOFTWARE, DATABASE OR DOCUMENTATION WILL NOT
INFRINGE ANY THIRD PARTY PATENTS, COPYRIGHTS, TRADEMARKS OR
OTHER RIGHTS.

The name of Princeton University or Princeton may not be used in
advertising or publicity pertaining to distribution of the software
and/or database.  Title to copyright in this software, database and
any associated documentation shall at all times remain with
Princeton University and LICENSEE agrees to preserve same.
```

## wordfreq

[wordfreq](https://github.com/rspeer/wordfreq) supplies the word frequencies that rank the vocabulary (`top_n_list` in [`pipeline/words.py`](pipeline/words.py)). Its code is Apache-2.0 and its data files are CC BY-SA 4.0 (<https://creativecommons.org/licenses/by-sa/4.0/>). The credits below are the ones wordfreq's own [README](https://github.com/rspeer/wordfreq/blob/master/README.md#license) asks for.

- Data extracted from Google Books Ngrams (<http://books.google.com/ngrams>) and Google Books Syntactic Ngrams (<http://commondatastorage.googleapis.com/books/syntactic-ngrams/index.html>). The terms of use of this data are: "Ngram Viewer graphs and data may be freely used for any purpose, although acknowledgement of Google Books Ngram Viewer as the source, and inclusion of a link to http://books.google.com/ngrams, would be appreciated."
- Data derived from these CC-licensed sources: the Leeds Internet Corpus, from the University of Leeds Centre for Translation Studies (<http://corpus.leeds.ac.uk/list.html>); Wikipedia, the free encyclopedia (<http://www.wikipedia.org>); and ParaCrawl, a multilingual Web crawl (<https://paracrawl.eu>).
- Data from OPUS OpenSubtitles 2018 (<http://opus.nlpl.eu/OpenSubtitles.php>), whose data originates from the OpenSubtitles project (<http://www.opensubtitles.org/>) and may be used with attribution to OpenSubtitles.
- Data from the SUBTLEX word lists (SUBTLEX-US, SUBTLEX-UK, SUBTLEX-CH, SUBTLEX-DE and SUBTLEX-NL), created by Marc Brysbaert et al. and available at <http://crr.ugent.be/programs-data/subtitle-frequencies>. They are distributed in wordfreq under these conditions: wordfreq and code derived from it must credit the SUBTLEX authors, and it must remain clear that SUBTLEX is freely available data.
- Some additional data was collected by a custom application that watches the streaming Twitter API, in accordance with Twitter's Developer Agreement & Policy; it gives statistics about words and does not republish any Twitter content.

## LDNOOBW word list

The list of words the game never offers (`HIDDEN` in [`pipeline/ladder.py`](pipeline/ladder.py)) starts from the English list of [List of Dirty, Naughty, Obscene, and Otherwise Bad Words](https://github.com/LDNOOBW/List-of-Dirty-Naughty-Obscene-and-Otherwise-Bad-Words), licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The entries were then edited, as the comment in `ladder.py` says.

## Models

Each model remains under its own licence. This project publishes measurements made with the models (activations summarised as word positions and neighbour lists), not model weights. The table lists the 28 models the site publishes, with the licence recorded on each model's Hugging Face page when this file was written (December 2026). The licence column gives the Hugging Face licence identifier in code type; where a record names no licence link, the link is the licence's standard text or the file in the model repository.

| Model | Hugging Face id | Licence | Link | Notes |
| --- | --- | --- | --- | --- |
| Qwen2.5-72B | [`Qwen/Qwen2.5-72B`](https://huggingface.co/Qwen/Qwen2.5-72B) | Qwen License Agreement (`other`, license_name `qwen`) | [licence](https://huggingface.co/Qwen/Qwen2.5-72B/blob/main/LICENSE) |  |
| DeepSeek-R1-Distill-Llama-70B | [`deepseek-ai/DeepSeek-R1-Distill-Llama-70B`](https://huggingface.co/deepseek-ai/DeepSeek-R1-Distill-Llama-70B) | MIT (`mit`) | [licence](https://huggingface.co/deepseek-ai/DeepSeek-R1/blob/main/LICENSE) | Model card: derived from Llama-3.3-70B-Instruct, [llama3.3 licence](https://huggingface.co/meta-llama/Llama-3.3-70B-Instruct/blob/main/LICENSE) |
| Llama-3.1-70B | [`meta-llama/Llama-3.1-70B`](https://huggingface.co/meta-llama/Llama-3.1-70B) | Llama 3.1 Community License (`llama3.1`) | [licence](https://huggingface.co/meta-llama/Llama-3.1-70B/blob/main/LICENSE) |  |
| Mixtral-8x7B-v0.1 | [`mistralai/Mixtral-8x7B-v0.1`](https://huggingface.co/mistralai/Mixtral-8x7B-v0.1) | Apache-2.0 (`apache-2.0`) | [licence](https://www.apache.org/licenses/LICENSE-2.0) |  |
| CodeLlama-34b-hf | [`codellama/CodeLlama-34b-hf`](https://huggingface.co/codellama/CodeLlama-34b-hf) | Llama 2 Community License (`llama2`) | [licence](https://huggingface.co/codellama/CodeLlama-34b-hf/blob/main/LICENSE) |  |
| DeepSeek-R1-Distill-Qwen-32B | [`deepseek-ai/DeepSeek-R1-Distill-Qwen-32B`](https://huggingface.co/deepseek-ai/DeepSeek-R1-Distill-Qwen-32B) | MIT (`mit`) | [licence](https://huggingface.co/deepseek-ai/DeepSeek-R1/blob/main/LICENSE) | Model card: derived from the Qwen2.5 series, [Apache-2.0](https://huggingface.co/Qwen/Qwen2.5-1.5B/blob/main/LICENSE) |
| QwQ-32B | [`Qwen/QwQ-32B`](https://huggingface.co/Qwen/QwQ-32B) | Apache-2.0 (`apache-2.0`) | [licence](https://huggingface.co/Qwen/QWQ-32B/blob/main/LICENSE) | Base: Qwen/Qwen2.5-32B, Apache-2.0 |
| gemma-4-31B | [`google/gemma-4-31B`](https://huggingface.co/google/gemma-4-31B) | Apache-2.0 (`apache-2.0`) | [licence](https://ai.google.dev/gemma/docs/gemma_4_license) |  |
| gemma-3-27b-pt | [`google/gemma-3-27b-pt`](https://huggingface.co/google/gemma-3-27b-pt) | Gemma Terms of Use (`gemma`) | [licence](https://ai.google.dev/gemma/terms) |  |
| Mistral-Small-24B-Base-2501 | [`mistralai/Mistral-Small-24B-Base-2501`](https://huggingface.co/mistralai/Mistral-Small-24B-Base-2501) | Apache-2.0 (`apache-2.0`) | [licence](https://www.apache.org/licenses/LICENSE-2.0) |  |
| gpt-oss-20b | [`openai/gpt-oss-20b`](https://huggingface.co/openai/gpt-oss-20b) | Apache-2.0 (`apache-2.0`) | [licence](https://www.apache.org/licenses/LICENSE-2.0) |  |
| Phi-4-reasoning | [`microsoft/Phi-4-reasoning`](https://huggingface.co/microsoft/Phi-4-reasoning) | MIT (`mit`) | [licence](https://huggingface.co/microsoft/Phi-4-reasoning/resolve/main/LICENSE) | Base: microsoft/phi-4, MIT |
| Mistral-Nemo-Base-2407 | [`mistralai/Mistral-Nemo-Base-2407`](https://huggingface.co/mistralai/Mistral-Nemo-Base-2407) | Apache-2.0 (`apache-2.0`) | [licence](https://www.apache.org/licenses/LICENSE-2.0) |  |
| gemma-3-12b-pt | [`google/gemma-3-12b-pt`](https://huggingface.co/google/gemma-3-12b-pt) | Gemma Terms of Use (`gemma`) | [licence](https://ai.google.dev/gemma/terms) | Base: google/gemma-3-12b |
| Qwen3-8B-Base | [`Qwen/Qwen3-8B-Base`](https://huggingface.co/Qwen/Qwen3-8B-Base) | Apache-2.0 (`apache-2.0`) | [licence](https://www.apache.org/licenses/LICENSE-2.0) |  |
| Llama-3.1-8B | [`meta-llama/Llama-3.1-8B`](https://huggingface.co/meta-llama/Llama-3.1-8B) | Llama 3.1 Community License (`llama3.1`) | [licence](https://huggingface.co/meta-llama/Llama-3.1-8B/blob/main/LICENSE) |  |
| Qwen2.5-Coder-7B | [`Qwen/Qwen2.5-Coder-7B`](https://huggingface.co/Qwen/Qwen2.5-Coder-7B) | Apache-2.0 (`apache-2.0`) | [licence](https://huggingface.co/Qwen/Qwen2.5-Coder-7B/blob/main/LICENSE) | Base: Qwen/Qwen2.5-7B, Apache-2.0 |
| Mistral-7B-v0.1 | [`mistralai/Mistral-7B-v0.1`](https://huggingface.co/mistralai/Mistral-7B-v0.1) | Apache-2.0 (`apache-2.0`) | [licence](https://www.apache.org/licenses/LICENSE-2.0) |  |
| Phi-4-mini-reasoning | [`microsoft/Phi-4-mini-reasoning`](https://huggingface.co/microsoft/Phi-4-mini-reasoning) | MIT (`mit`) | [licence](https://huggingface.co/microsoft/Phi-4-mini-reasoning/resolve/main/LICENSE) |  |
| Llama-3.2-3B | [`meta-llama/Llama-3.2-3B`](https://huggingface.co/meta-llama/Llama-3.2-3B) | Llama 3.2 Community License (`llama3.2`) | [licence](https://huggingface.co/meta-llama/Llama-3.2-3B/raw/main/LICENSE.txt) |  |
| phi-2 | [`microsoft/phi-2`](https://huggingface.co/microsoft/phi-2) | MIT (`mit`) | [licence](https://huggingface.co/microsoft/phi-2/resolve/main/LICENSE) |  |
| gemma-2-2b | [`google/gemma-2-2b`](https://huggingface.co/google/gemma-2-2b) | Gemma Terms of Use (`gemma`) | [licence](https://ai.google.dev/gemma/terms) |  |
| DeepSeek-R1-Distill-Qwen-1.5B | [`deepseek-ai/DeepSeek-R1-Distill-Qwen-1.5B`](https://huggingface.co/deepseek-ai/DeepSeek-R1-Distill-Qwen-1.5B) | MIT (`mit`) | [licence](https://huggingface.co/deepseek-ai/DeepSeek-R1/blob/main/LICENSE) | Model card: derived from the Qwen2.5 series, [Apache-2.0](https://huggingface.co/Qwen/Qwen2.5-1.5B/blob/main/LICENSE) |
| SmolLM2-1.7B | [`HuggingFaceTB/SmolLM2-1.7B`](https://huggingface.co/HuggingFaceTB/SmolLM2-1.7B) | Apache-2.0 (`apache-2.0`) | [licence](https://www.apache.org/licenses/LICENSE-2.0) |  |
| gpt2-xl | [`openai-community/gpt2-xl`](https://huggingface.co/openai-community/gpt2-xl) | MIT (`mit`) | [licence](https://opensource.org/license/mit) |  |
| Llama-3.2-1B | [`meta-llama/Llama-3.2-1B`](https://huggingface.co/meta-llama/Llama-3.2-1B) | Llama 3.2 Community License (`llama3.2`) | [licence](https://huggingface.co/meta-llama/Llama-3.2-1B/raw/main/LICENSE.txt) |  |
| gemma-3-1b-pt | [`google/gemma-3-1b-pt`](https://huggingface.co/google/gemma-3-1b-pt) | Gemma Terms of Use (`gemma`) | [licence](https://ai.google.dev/gemma/terms) |  |
| gpt2 | [`openai-community/gpt2`](https://huggingface.co/openai-community/gpt2) | MIT (`mit`) | [licence](https://opensource.org/license/mit) |  |

## three.js

The site's JavaScript bundles [three.js](https://github.com/mrdoob/three.js) 0.187.0, the only runtime dependency in [`web/package.json`](web/package.json), to draw the word cloud. The build removes the licence comment from the bundled code, so the licence is reproduced here from the package's `LICENSE` file.

```text
The MIT License

Copyright © 2010-2026 three.js authors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
```

## Fonts and other files

- Newsreader Italic (`prototypes/connected-home/public/lab/italic.woff2`): copyright 2020 The Newsreader Project Authors (<http://github.com/productiontype/Newsreader>), licensed under the SIL Open Font License 1.1. The licence text is in [`prototypes/connected-home/public/lab/newsreader-LICENSE`](prototypes/connected-home/public/lab/newsreader-LICENSE).
- Instrument Sans (`web/src/landing/fonts/instrument-sans.woff2`, Latin subset from Google Fonts): copyright 2022 The Instrument Sans Project Authors (<https://github.com/Instrument/instrument-sans>), licensed under the SIL Open Font License 1.1. The licence text is in [`web/src/landing/fonts/instrument-sans-OFL.txt`](web/src/landing/fonts/instrument-sans-OFL.txt).
- Noto Serif Display (`web/src/landing/fonts/noto-serif-display.woff2`, Latin subset from Google Fonts): copyright 2012 Google Inc., licensed under the SIL Open Font License 1.1. The licence text is in [`web/src/landing/fonts/noto-serif-display-OFL.txt`](web/src/landing/fonts/noto-serif-display-OFL.txt).
- No other font file is checked in under `web/public`, `docs` or `prototypes`.
