// The growing bubble: counts real distances in the published map, on the visitor's own device.
import { $, calm, clamp, createProgram, el, onView, pixelRatio } from './core';
import { data, findModel, loadMap } from './store';

const VERTEX =
  'attribute vec3 a;uniform vec4 r;uniform vec3 v;uniform float R,P;varying float q,z;void main(){float l=length(a);vec3 p=vec3(r.x*a.x+r.y*a.z,a.y,-r.y*a.x+r.x*a.z);p=vec3(p.x,r.z*p.y-r.w*p.z,r.w*p.y+r.z*p.z);q=l<R?1.:0.;gl_Position=vec4((p.x-v.x)*v.z,(p.y-v.y)*v.z,-p.z*.2,1.);gl_PointSize=(q>.5?3.4:2.1)*P+1.;z=gl_PointSize;}';
const FRAGMENT =
  'precision highp float;varying float q,z;void main(){float e=clamp((.5-length(gl_PointCoord-.5))*z,0.,1.);if(e<=0.)discard;gl_FragColor=(q>.5?vec4(.86,.2,.09,1.):vec4(.08,.09,.13,1.)*.5)*e;}';

interface Bubble {
  gl: WebGLRenderingContext | null;
  uniform: (name: string) => WebGLUniformLocation | null;
  /** The distance from cat to cats. */
  reach: number;
  /** The distance of every other word from cat, nearest first. */
  sorted: Float32Array;
  /** How many words are closer to cat than cats is. */
  closer: number;
  cats: number[];
}

let bubble: Bubble | null = null;
let radius = 0;
let homeYaw = 0;
let yaw = 0;
/** When the bubble started growing; 0 until its first frame, null when it is still. */
let started: number | null = null;
let visible = false;
let raf = 0;

async function load(cat: number, cats: number): Promise<void> {
  const x = await loadMap(findModel('qwen2.5-72b'));
  const n = data.words.length;
  const points = new Float32Array(n * 3);
  for (let i = 0; i < n * 3; i++) points[i] = (x[i] - x[cat * 3 + (i % 3)]) / 32767;
  const distance = new Float32Array(n);
  for (let i = 0; i < n; i++) distance[i] = Math.hypot(points[i * 3], points[i * 3 + 1], points[i * 3 + 2]);
  const reach = distance[cats];
  const sorted = distance.filter((_, i) => i !== cat && i !== cats).sort();
  const gl = $<HTMLCanvasElement>('#bc').getContext('webgl', { alpha: true, antialias: false });
  bubble = {
    gl,
    uniform: () => null,
    reach,
    sorted,
    closer: sorted.filter((v) => v < reach).length,
    cats: [points[cats * 3], points[cats * 3 + 1], points[cats * 3 + 2]],
  };
  radius = 0;
  homeYaw = yaw = Math.atan2(bubble.cats[2], bubble.cats[0]);
  if (!gl) return;
  const program = createProgram(gl, VERTEX, FRAGMENT);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, points, gl.STATIC_DRAW);
  const location = gl.getAttribLocation(program, 'a');
  gl.enableVertexAttribArray(location);
  gl.vertexAttribPointer(location, 3, gl.FLOAT, false, 0, 0);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  bubble.uniform = (name) => gl.getUniformLocation(program, name);
  new IntersectionObserver((entries) => {
    visible = entries[entries.length - 1].isIntersecting;
    if (visible) tick();
  }).observe($('#bs'));
  drawBubble();
}

export function drawBubble(): void {
  const stage = $('#bs');
  const width = stage.clientWidth;
  const height = stage.clientHeight;
  const canvas = $<HTMLCanvasElement>('#bc');
  const ratio = pixelRatio();
  const gl = bubble?.gl;
  if (!bubble || !gl || !width) return;
  if (canvas.width !== ((width * ratio) | 0)) {
    canvas.width = width * ratio;
    canvas.height = height * ratio;
  }
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const cp = Math.cos(0.25);
  const sp = Math.sin(0.25);
  const turn = (a: number[]) => [cy * a[0] + sy * a[2], cp * a[1] - sp * (-sy * a[0] + cy * a[2])];
  const s = turn(bubble.cats);
  const zoom = Math.min(1.1, 0.74 / bubble.reach);
  const mx = s[0] * 0.35;
  const my = s[1] * 0.35;
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.uniform4f(bubble.uniform('r'), cy, sy, cp, sp);
  gl.uniform3f(bubble.uniform('v'), mx, my, zoom);
  gl.uniform1f(bubble.uniform('R'), radius);
  gl.uniform1f(bubble.uniform('P'), ratio);
  gl.drawArrays(gl.POINTS, 0, data.words.length);
  const pin = (element: HTMLElement, a: number[]) => {
    const x = ((a[0] - mx) * zoom * width) / 2 + width / 2;
    const y = height / 2 - ((a[1] - my) * zoom * height) / 2;
    element.style.transform = `translate(${clamp(x - element.offsetWidth / 2, 6, width - element.offsetWidth - 6)}px,${clamp(y - 44, 6, height - 42)}px)`;
  };
  pin($('#pc'), [0, 0]);
  pin($('#ps'), s);
}

// how many words the bubble has swallowed so far
function showCount(): void {
  if (!bubble) return;
  let low = 0;
  let high = bubble.sorted.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (bubble.sorted[middle] < radius) low = middle + 1;
    else high = middle;
  }
  $('#cnt').textContent = low.toLocaleString('en');
}

function done(): void {
  if (!bubble) return;
  $('#cnt').textContent = bubble.closer.toLocaleString('en');
  const grow = $<HTMLButtonElement>('#grow');
  grow.disabled = false;
  grow.textContent = 'Pop it and try again';
  $('#after').replaceChildren(
    `So on the map, cats is ${(bubble.closer + 1).toLocaleString('en')}th. Squashing a model into a picture bends the distances, which is why the word lists are public too. `,
    el('b', { textContent: 'You just checked that yourself, on your own device.' }),
  );
  $('#proud').hidden = false;
}

function tick(): void {
  if (raf) return;
  raf = requestAnimationFrame((time) => {
    raf = 0;
    if (!calm.matches) yaw = homeYaw + Math.sin(time * 0.00035) * 0.4;
    if (started !== null && bubble) {
      started ||= time;
      const u = clamp((time - started) / 5200, 0, 1);
      radius = bubble.reach * (u < 0.5 ? 2 * u * u : 1 - (1 - u) * (1 - u) * 2);
      showCount();
      if (u === 1) {
        started = null;
        done();
      }
    }
    drawBubble();
    if (visible && (!calm.matches || started !== null)) tick();
  });
}

/** Loads the map when the section comes near, and hides the section for a data set without cat and cats. */
export function setupBubble(): void {
  const cat = data.index.get('cat');
  const cats = data.index.get('cats');
  if (cat === undefined || cats === undefined) {
    $('#check').hidden = true;
    return;
  }
  const grow = $<HTMLButtonElement>('#grow');
  grow.onclick = () => {
    if (!bubble?.reach) return;
    grow.disabled = true;
    $('#after').textContent = '';
    if (calm.matches) {
      radius = bubble.reach;
      drawBubble();
      done();
    } else {
      radius = 0;
      started = 0;
      tick();
    }
  };
  onView(
    $('#bs'),
    () => {
      load(cat, cats).catch(() => {
        $('#after').textContent = 'The map didn’t load. Reload the page to try again.';
      });
    },
    0.01,
  );
}
