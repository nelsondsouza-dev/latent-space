// The shareable view lives in the query string:
//   ?m=<model>&vs=<second model>&w=<word>&v=<yaw>,<pitch>,<distance>&layer=<layer number>
// Unknown params (such as ?webgl) are left alone. replaceState keeps history clean.
export interface View {
  m: string | null;
  vs: string | null;
  layer: string | null;
  w: string | null;
  v: [number, number, number] | null;
}

export function readView(): View {
  const q = new URLSearchParams(location.search);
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
  const q = new URLSearchParams(location.search);
  const set = (k: string, val: string | null) => (val ? q.set(k, val) : q.delete(k));
  set('m', view.m);
  set('vs', view.vs);
  set('layer', view.layer);
  set('w', view.w);
  set('v', view.v ? view.v.map((x) => x.toFixed(2)).join(',') : null);
  const qs = q
    .toString()
    .replace(/%2C/g, ',')
    .replace(/([?&]|^)webgl=(&|$)/, '$1webgl$2');
  const next = location.pathname + (qs ? `?${qs}` : '') + location.hash;
  if (next !== location.pathname + location.search + location.hash) history.replaceState(null, '', next);
}
