const fs = require('fs');
const read = (p) => fs.readFileSync(p, 'utf8'),
  write = (p, s) => fs.writeFileSync(p, s);
const { models, words, version } = require('./public/research/index.json');
const data = require('./public/data/models.json').models;
const hidden = require('./src/ladder.json').hidden;
const anchors =
  'home kitchen love hate joy bank money river mother mom mothers child father tomorrow yesterday tonight today morrow coffee moon snow desert house family sicily sicilian sickly rain cat milk sugar honey household room bedroom'.split(
    ' ',
  );
const chunks = models.map((m, i) => {
  if (m.id !== data[i].id) throw Error('Mismatched model');
  const file = data[i].nn;
  m.nn = file;
  const r = new Uint16Array(fs.readFileSync('public/data/' + file).buffer);
  let queue = anchors.map((x) => words.indexOf(x)),
    rows = {};
  for (let n = 0; n < 3; n++) {
    const next = new Set();
    for (const j of queue)
      if (!rows[j]) {
        rows[j] = Array.from(r.slice(j * 10, j * 10 + 10));
        for (let v of rows[j]) next.add(v);
      }
    queue = next;
  }
  return rows;
});
const samples = data.map((m) => {
  const { layers: ls, nn } = m.depth,
    values = new Uint16Array(fs.readFileSync('public/data/' + nn).buffer);
  return {
    ls,
    rows: ['bank', 'milk', 'home', 'love', 'cat'].map((w) =>
      ls.map((_, i) => {
        const p = (words.length * i + words.indexOf(w)) * 10;
        return Array.from(values.slice(p, p + 10), (v) => words[v]);
      }),
    ),
  };
});
write('public/lab/seed.js', 'const atlas=' + JSON.stringify({ words, models, edition: version, anchors, chunks, hidden, samples }));
if (process.argv.includes('--seed')) process.exit(0);
const nav = read('src/site-nav.html')
  .replace(
    '<!--PAGE_TOOL-->',
    `<button id="manual" aria-label="How it works" title="How it works">ⓘ</button><button id="sound" data-act="sound" aria-label="Sound" hidden></button>`,
  )
  .replace('id="theme"', 'id="theme" data-act="theme"');
const collectionNav = nav
  .replace(/<button id="manual".*?<button type="button" id="theme"/s, '<button type="button" id="theme"')
  .replace('data-tab="Experiments">', 'aria-current="page"><i class="lens" aria-hidden="true"></i>');
write(
  'dist/experiments.html',
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1,viewport-fit=cover">
<title>Experiments · Latent Space</title><link rel="icon" href="./favicon.svg"><link rel="stylesheet" href="./lab/foundation.css"><link rel="stylesheet" href="./site-lab.css"><link rel="stylesheet" href="./collection.css"><script>${read('theme-init.js')}</script></head>
<body data-page="Experiments">${collectionNav}<main id="collection"></main><script src="./site-lab.js"></script><script src="./collection.js"></script></body></html>`,
);
const template = read('home-template.html');
write(
  'dist/human.html',
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta name="theme-color" content="#f5efdf"><title>Experiments · Latent Space</title>
<link rel="icon" href="/favicon.svg"><link rel="stylesheet" href="/lab/foundation.css"><link rel="stylesheet" href="/site-lab.css"><link rel="stylesheet" href="/lab/lab.css"><link rel="stylesheet" href="/lab/way.css">
<script>${read('theme-init.js')}</script></head>
<body class="experiment">${nav}<div id="tour"></div>
<main id="stage"><p class="loading" role="status">Opening the experiment…</p></main>
<template id="home-template">${template}</template>
<dialog id="details" aria-labelledby="details-title"></dialog>
<script src="/site-lab.js"></script><script>
(async()=>{
 for(const file of ['seed','paths','core'])await new Promise((resolve,reject)=>{
 const script=document.createElement('script')
 script.src='/lab/'+file+'.js';script.onload=resolve;script.onerror=reject
 document.body.append(script)
 })
})().catch(()=>{
 document.querySelector('#stage').innerHTML='<h1>Couldn’t open the word lists.</h1><p>Check your connection and try again.</p><button class="act solid" onclick="location.reload()">Try again</button>'
 document.querySelector('#theme').onclick=()=>{document.documentElement.dataset.theme=document.documentElement.dataset.theme==='dark'?'light':'dark'}
})
</script></body></html>`,
);
console.log('Ready', version, fs.statSync('dist/lab/seed.js').size);
require('./trail-build.cjs');
