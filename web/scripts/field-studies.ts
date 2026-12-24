import data from '../field-studies.json';
import { pair } from '../src/findings';

// These are transcriptions from Compare, kept separate from the data pipeline.
// Each character is one rank in UI order. X is tenth and - is outside the list.
export function fieldStudies(html: (s: string) => string) {
  const { version, studies } = data;
  const entries = studies.map((s) => {
    const pairs = Object.entries(s.pairs);
    const rows = pairs.map(([key, ranks]) => {
      if (!/^[a-z]+ [a-z]+$/.test(key) || !/^[1-9X-]{28}$/.test(ranks)) throw Error('Malformed field observation');
      const [w, track] = key.split(' ');
      const query = new URLSearchParams({ w, track, m: pair[0], vs: pair[1], version });
      return `<tr><td><a href="./compare.html#${html(query.toString())}">${w} → ${track}</a></td><td>${ranks.replaceAll('-', '').length}</td><td>${ranks.split('1').length - 1}</td></tr>`;
    });
    return `<details class="field"><summary>${html(s.title)}</summary>
    <p>${html(s.question)} ${html(s.prediction)}</p>
    <p><strong>${html(s.observed)}</strong></p>
    <p>${html(s.control)}</p>
    <p>${html(s.challenge)}</p>
    <h3>Interpretation</h3><p>${html(s.lesson)}</p>
    <p>${html(s.alternative)} ${html(s.limits)}</p>
    <h3>Try it yourself</h3>
    <p>Open a pair below. In Compare, choose “See all 28 models” to check each rank. “Outside ten” gives no exact rank. When two candidates are both missing, their relative proximity is unknown.</p>
    <p>${html(s.followUp)}</p>
    ${s.pairs['milk sugar'] ? '<p><a href="./explore.html?w=milk&amp;m=llama-3.1-70b&amp;layer=80">Milk at layer 80 →</a> · <a href="./explore.html?w=sugar&amp;m=llama-3.1-70b&amp;layer=80">Sugar at layer 80 →</a></p>' : ''}
    <table><caption>Models out of 28</caption><thead><tr><th>Open a pair</th><th>Top ten</th><th>First</th></tr></thead><tbody>${rows.join('')}</tbody></table>
    </details>`;
  });
  return `<section id="fields" data-version="${html(version)}" hidden>
    <h2>Field studies</h2>
    <p>I used Compare to test these questions. I put each of 30,000 words in “The word is …”. The tables use the default layer for each model. DeepSeek and Gemma refer to the two columns you see when you open a pair. The same model can appear in many counts. Related models can share training history.</p>
    ${entries.join('')}</section>`;
}
