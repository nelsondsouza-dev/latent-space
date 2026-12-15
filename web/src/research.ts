import './theme';
import './design.css';
import './research.css';
import { duet } from './duet';
import { blockSize, type Index, type Study, unpack } from './findings';
import { journal } from './journal';
import { compare } from './research-compare';
import { get } from './research-ui';

const book = document.body.dataset.page === 'Learnings';
const main = get('main');
async function request(file: string) {
  const response = await fetch(`./research/${file}`);
  if (!response.ok) throw new Error(`Missing ${file}`);
  return response;
}
async function open() {
  const data: Index = await (await request('index.json')).json();
  const { words, models, version } = data;
  if (
    !/^[a-f0-9]{16}$/.test(version) ||
    !words.every((w) => /^[a-z]+$/.test(w)) ||
    !models.every((m) => /^[\w.-]+$/.test(m.id) && /^[\w .+-]+$/.test(m.name) && Number.isInteger(m.layer))
  )
    throw new Error('Invalid index');
  if (book) {
    const study: Study = await (await request(`${version}-study.json`)).json();
    journal(data, study);
  } else {
    const load = async (word: string) => {
      const id = words.indexOf(word);
      if (id < 0) throw new Error('Unknown word');
      const block = Math.floor(id / blockSize);
      const bytes = await (await request(`${version}-${block}.bin`)).arrayBuffer();
      if (bytes.byteLength !== Math.min(blockSize, words.length - block * blockSize) * models.length * 20) throw new Error('Incomplete word block');
      const rows = unpack(new Uint16Array(bytes), id % blockSize, models.length);
      if (rows.some((row) => row.includes(id) || new Set(row).size !== 10 || row.some((i) => i >= words.length))) throw new Error('Invalid neighbours');
      return rows;
    };
    await compare(data, load);
  }
}
if (!book && duet())
  window.onhashchange = () => {
    if (!duet()) location.reload();
  };
else
  open().catch(() => {
    main.innerHTML = '<h1>These lists couldn’t load.</h1><p>Check your connection or reload for the latest data.</p><button class="solid">Try again</button>';
    get('main button').onclick = () => location.reload();
  });
