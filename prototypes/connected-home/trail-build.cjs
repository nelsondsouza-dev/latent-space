const fs = require('fs'),
  read = (f) => fs.readFileSync(f, 'utf8');
const { models, words, version } = JSON.parse(read('public/research/index.json'));
const raw = JSON.parse(read('public/data/models.json')).models;
const phi = models.findIndex((m) => m.id === 'phi-4-mini-reasoning');
const keys = ['home', 'house', 'kitchen', 'household'];
const data = models.map(({ id, name, layer }, i) => {
  const m = raw[i];
  if (m.id !== id) throw Error(id);
  const a = fs.readFileSync('public/data/' + m.nn);
  const row = (w) => Array.from({ length: 10 }, (_, j) => words[a.readUInt16LE(words.indexOf(w) * 20 + 2 * j)]);
  const head = i === phi ? [...new Set([...keys, ...row('home'), ...row('kitchen')])] : keys;
  return { id, name, layer, rows: Object.fromEntries(head.map((x) => [x, row(x)])) };
});
const links = Object.fromEntries(Object.keys(data[phi].rows).map((w) => [w, words.indexOf(w)]));
fs.writeFileSync(
  'dist/trail-data.json',
  JSON.stringify({ edition: version, models: data, phi, links, file: raw[phi].file, count: words.length }),
);
for (const filename of ['index', 'journey', 'experiments', 'compare', 'learnings']) {
  const path = 'dist/' + filename + '.html';
  const html = read(path)
    .replace(
      '<head>',
      `<head>
<script>window.inTrail=new URLSearchParams(location.search).get('trail')==='home';if(window.inTrail)document.documentElement.classList.add('inTrail')</script>
<style>
/* Keep opt-in active while switching from the full tool to the investigation stylesheet. */
@media(prefers-reduced-motion:no-preference){@view-transition{navigation:auto}}
.inTrail:not(.trailReady) body{visibility:hidden}
</style>`,
    )
    .replace(
      /<script type="module" crossorigin src="([^"]+)"><\/script>/g,
      (_, src) => `<script type="module">if(!window.inTrail)await import("${src}")</script>`,
    )
    .replace(
      '</body>',
      `<script>
if(window.inTrail){
 for(const link of document.querySelectorAll('link[rel="stylesheet"]'))link.disabled=true
 const head=document.querySelector('.site-bar')
 const tools=head.querySelector('.site-tools')
 tools.replaceChildren(head.querySelector('#theme'),head.querySelector('.source-link'))
 const main=document.createElement('main')
 main.id='trail'
 main.innerHTML='<p role="status">Opening the home investigation…</p>'
 document.body.replaceChildren(head,main)
 document.body.className=''
 const ready=['/lab/foundation.css','/site-lab.css','/trail.css'].map(href=>new Promise(done=>{
 const link=document.createElement('link');link.rel='stylesheet';link.href=href
 link.onload=link.onerror=done;document.head.append(link)
 }))
 Promise.all(ready).then(()=>document.documentElement.classList.add('trailReady'))
 const script=document.createElement('script');script.src='/trail.js'
 script.onerror=()=>{main.innerHTML='<p>Couldn’t open the investigation.</p><a href="">Retry</a>'}
 document.body.append(script)
}
</script></body>`,
    );
  fs.writeFileSync(path, html);
}
