import './design.css';
import './research.css';
import { blockSize, type Index, type Study, unpack } from './findings';
import { journal } from './journal';
import { compare } from './research-compare';
import { get } from './research-ui';

const book = document.body.dataset.page === 'Learnings';
const main = get('main');
const theme = get('#theme');
const darkMode = () => document.documentElement.dataset.theme === 'dark';
function apply(dark: boolean) {
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  theme.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
  theme.innerHTML = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true">${dark ? '<circle cx="12" cy="12" r="5"/><path d="M12 1v2m0 18v2M1 12h2m18 0h2M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2"/>' : '<path d="M21 14A9 9 0 0 1 10 3a9 9 0 1 0 11 11Z"/>'}</svg>`;
}
let initial = matchMedia('(prefers-color-scheme: dark)').matches;
try {
  const choice = localStorage.getItem('ls-theme');
  if (choice) initial = choice === 'dark';
} catch {}
apply(initial);
theme.onclick = () => {
  apply(!darkMode());
  try {
    localStorage.setItem('ls-theme', darkMode() ? 'dark' : 'light');
  } catch {}
};
for (const a of document.querySelectorAll('nav a')) if (a.textContent === document.body.dataset.page) a.setAttribute('aria-current', 'page');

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
open().catch(() => {
  main.innerHTML = '<h1>These lists couldn’t load.</h1><p>Check your connection or reload for the latest data.</p><button class="solid">Try again</button>';
  get('main button').onclick = () => location.reload();
});
