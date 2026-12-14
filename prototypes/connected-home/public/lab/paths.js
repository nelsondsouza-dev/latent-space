const graph = (() => {
  const { models, words, chunks, edition } = atlas;
  const ids = new Map(words.map((w, i) => [w, i]));

  let tables;
  const row = (i, w) => {
    const id = ids.get(w);
    return Array.from(tables ? tables[i].subarray(id * 10, id * 10 + 10) : chunks[i][id], (j) => words[j]);
  };
  let request;
  async function ensure(w) {
    if (tables || atlas.anchors.includes(w)) return;
    request ??= Promise.all(
      models.map(async (m) => {
        const res = await fetch('/data/' + m.nn);
        if (!res.ok) throw Error('Unavailable');
        const data = new Uint16Array(await res.arrayBuffer());
        if (data.length !== words.length * 10) throw Error('Incomplete');
        return data;
      }),
    ).catch((e) => {
      request = null;
      throw e;
    });
    tables = await request;
  }
  // Breadth first, directed, ranked edges. Keep all shortest simple paths up to three hops.
  const cache = new Map();
  function routes(i, from, to, k = 10) {
    if (!ids.has(from) || !ids.has(to) || from === to) return [];
    const key = [i, from, to, k].join('/');
    if (cache.has(key)) return cache.get(key);
    const start = ids.get(from),
      end = ids.get(to),
      t = tables?.[i];
    let fronts = [[start]],
      found = [];
    for (let d = 0; d < 3 && !found.length; d++) {
      const next = [];
      for (const path of fronts) {
        const offset = path.at(-1) * 10;
        for (let j = 0; j < k; j++) {
          const v = t ? t[offset + j] : chunks[i][path.at(-1)][j];
          if (v === end) found.push([...path, v].map((x) => words[x]));
          else if (d < 2 && !path.includes(v)) next.push([...path, v]);
        }
      }
      fronts = next;
    }
    if (cache.size > 400) cache.clear();
    cache.set(key, found);
    return found;
  }
  return { ensure, row, routes, has: (w) => ids.has(w), wordId: (w) => ids.get(w), models, edition, words };
})();
