# Compare and Learnings

Compare follows one neighbour through two ordered lists and checks its rank in every published model. Learnings tests spelling patterns across words and layers and shows how a neighbourhood changes when you reverse a pair. This is an exploratory view of one prompt template. A neighbourhood cannot establish a cause.

## Run locally

With the published data in web/public/data, run `bun run dev` from web. Open /compare.html and /learnings.html. Both dev and build regenerate public/research. The normal build copies the result into dist. It needs no inference service or database.

The data edition covers the vocabulary and tags, model IDs, names, default layers, all default neighbour rows and both study models’ depth arrays and layer numbers. A change to the schema or ordering requires updating the edition prefix in scripts/build-research.ts. A change to the reviewed list leaves the data edition alone. Readers keep their earlier notes, with replay disabled when the data edition changes.

Each binary file spans up to 128 consecutive words. Read ten little-endian Uint16 vocabulary indices per model, in model order, then advance to the next word. The last file can be shorter. The study file contains all candidate nouns, counts by model, example lists, sampled layers, direction checks and reviewed evidence. A research page requests the index and either one block or the study file.

## Contribute

1. Open Compare. Pick a word in either list, then choose **Add to Learnings**. Notes stay in this browser and can be removed there.
2. In the notebook choose **Propose for publication**. The GitHub link prepares a public issue with a replay URL and a JSON record. Private notes are excluded. Explain what you observed and what would count against it. Posting requires a GitHub account.
3. When reviewing, copy just the JSON line to a file and run `bun scripts/build-research.ts --check finding.json` from web. The checker accepts only version, word, track and the two model IDs. It recomputes layers, ranks, overlap and the number of models listing or ranking the neighbour first. A rank of zero means outside the reported ten. The checker rejects duplicate pairs even with reversed model order. Reversing word direction asks a different question.
4. Replay the evidence and check the proposed interpretation independently. If accepted, add only the verified finding object to web/approved.json. Never copy issue HTML, comments or supplied scores into the site. Verify the rebuilt entry and replay link in Learnings. Publication follows the usual reviewed static release. A new data edition requires deliberate revalidation of every approved entry. Stand-in data can only build an empty approved list because it cannot verify a real finding.
