// Map state stays after # so reloads and same-site requests omit it.
// Keep reading old query links. Preserve unrelated parameters and anchors.
export interface View {
  m: string | null;
  vs: string | null;
  layer: string | null;
  w: string | null;
  v: [number, number, number] | null;
}

export function readView(): View {
  const q = new URLSearchParams(`${location.hash.split('#').at(-1)}&${location.search.slice(1)}`);
  const v = q.get('v')?.split(',').map(Number);
  return {
    m: q.get('m'),
    vs: q.get('vs'),
    layer: q.get('layer'),
    w: q.get('w'),
    v: v && v.length === 3 && v.every(Number.isFinite) ? (v as [number, number, number]) : null,
  };
}

export function writeView(view: View): void {
  const query = new URLSearchParams(location.search);
  const q = new URLSearchParams();
  for (const key of Object.keys(view)) query.delete(key);
  const set = (k: string, val: string | null) => val && q.set(k, val);
  set('m', view.m);
  set('vs', view.vs);
  set('layer', view.layer);
  set('w', view.w);
  set('v', view.v ? view.v.map((x) => x.toFixed(2)).join(',') : null);
  const qs = query.toString().replace(/([?&]|^)webgl=(&|$)/, '$1webgl$2');
  const anchor = location.hash.replace(/#(m|vs|layer|w|v)=.*/, '');
  const next = location.pathname + (qs ? `?${qs}` : '') + anchor + (q.size ? `#${q}`.replace(/%2C/g, ',') : '');
  if (next !== location.pathname + location.search + location.hash) history.replaceState(null, '', next);
}
