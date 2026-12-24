// The word cloud. Every word drawn live from the public positions, one canvas pixel per screen pixel (up to 8K).
// It can fly from one model's map to another, travel to a word, and dim everything except that word's neighbours.
import { $, calm, clamp, createProgram, el, svg } from './core';
import { data } from './store';

type Colour = readonly [number, number, number];
interface Kind {
  name: string;
  colour: Colour;
  has: (category: number) => boolean;
}

const OTHER: Kind = { name: 'everything else', colour: [240, 226, 190], has: () => true };
export const KINDS: Kind[] = [
  { name: 'actions', colour: [255, 111, 82], has: (c) => c >= 30 },
  { name: 'descriptions', colour: [150, 164, 200], has: (c) => c < 4 },
  { name: 'nature and food', colour: [73, 214, 180], has: (c) => [6, 14, 21].includes(c) },
  { name: 'places', colour: [120, 205, 255], has: (c) => c === 16 },
  { name: 'people and groups', colour: [122, 146, 255], has: (c) => [19, 15].includes(c) },
  { name: 'things', colour: [255, 190, 72], has: (c) => [7, 18, 28, 20].includes(c) },
  { name: 'ideas and feelings', colour: [214, 140, 255], has: (c) => [9, 13, 10, 8, 27].includes(c) },
  OTHER,
];

export function kindColour(category: number): Colour {
  return (KINDS.find((kind) => kind.has(category)) ?? OTHER).colour;
}

export function cssColour(colour: Colour): string {
  return `rgb(${colour})`;
}

// a,b: where the word is on this map and the next. k: colour. s: its own swirl and delay, so words leave one by one. f: is it a neighbour?
const VERTEX = `attribute vec3 a,b,k;attribute vec4 s;attribute float f;uniform float u,P,Z,H;uniform vec2 v,o;uniform vec3 c;uniform vec4 r;varying vec4 q;varying float z;
  void main(){float e=clamp(u*1.45-s.w,0.,1.);e=e*e*e*(e*(e*6.-15.)+10.);vec3 p=mix(a,b,e)*4.0005+s.xyz*sin(3.14159*e);p=(p-c)*Z;
  float x=r.x*p.x+r.y*p.z,w=-r.y*p.x+r.x*p.z,y=r.z*p.y-r.w*w;w=r.w*p.y+r.z*w;float d=2.9-w;gl_Position=d<.35?vec4(2.,2.,2.,1.):vec4(x/d*v.x+o.x,y/d*v.y+o.y,0.,1.);
  z=clamp(5.4*pow(Z,.3)/d,1.2,6.5)*(1.+f*H*1.1)*P+1.;gl_PointSize=z;q=vec4(k,clamp(1.6-d*.34,.14,.95)*mix(1.,.52+f*.6,H));}`;
const FRAGMENT =
  'precision highp float;varying vec4 q;varying float z;void main(){float e=clamp((.5-length(gl_PointCoord-.5))*z,0.,1.);if(e<=0.)discard;gl_FragColor=vec4(q.rgb,1.)*(q.a*e);}';

function ease5(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

export interface CloudOptions {
  yaw?: number;
  /** Turns per second. */
  spin?: number;
  /** Rock from side to side by this much instead of spinning. */
  sway?: number;
  /** The height and width, in pixels, at which the cloud is drawn at its natural size. */
  tall?: number;
  broad?: number;
  /** Seconds a flight from one map to another takes. */
  speed?: number;
}

interface Camera {
  c: number[];
  z: number;
}

/** The part of the stage that is not covered: left, top, right, bottom as fractions. */
type Area = [number, number, number, number];

export interface Label {
  i: number;
  cls?: string;
}

interface Mark {
  i: number;
  name: HTMLSpanElement;
  line: SVGLineElement;
  width: number;
  height: number;
  /** How far the name has stepped up or down to avoid another one. */
  nudge: number;
}

export class Cloud {
  /** The map the words are on, or flying to. */
  map = 0;
  pitch = 0.31;
  private from = 0;
  private progress = 1;
  private yaw: number;
  private readonly spin: number;
  private cam: Camera = { c: [0, 0, 0], z: 1 };
  private aim: Camera = { c: [0, 0, 0], z: 1 };
  private area: Area = [0, 0, 1, 1];
  private areaAim: Area = [0, 0, 1, 1];
  private dim = 0;
  private dimAim = 0;
  private marks: Mark[] = [];
  private focus: number | undefined;
  private visible = false;
  private raf = 0;
  private last = 0;
  private pixelWidth = 0;
  private pixelHeight = 0;

  private readonly canvas: HTMLCanvasElement;
  private readonly gl: WebGLRenderingContext;
  private readonly overlay: SVGSVGElement;
  private readonly count: number;
  /** Positions of every map, one after another: Int16 xyz per word. */
  private readonly positions: Int16Array<ArrayBuffer>;
  private readonly positionBuffer: WebGLBuffer;
  private readonly swirl: Float32Array<ArrayBuffer>;
  private readonly lit: Float32Array<ArrayBuffer>;
  private readonly litBuffer: WebGLBuffer;
  private readonly aAttribute: number;
  private readonly bAttribute: number;
  private readonly uniforms: Record<string, WebGLUniformLocation | null> = {};
  private readonly host: HTMLElement;
  private readonly options: CloudOptions;

  constructor(host: HTMLElement, first: Int16Array, slots: number, options: CloudOptions = {}) {
    this.host = host;
    this.options = options;
    this.yaw = options.yaw ?? 0;
    this.spin = options.spin ?? 0.09;
    this.count = first.length / 3;
    this.positions = new Int16Array(first.length * slots);
    this.positions.set(first);
    this.canvas = $<HTMLCanvasElement>('canvas', host);
    const gl = this.canvas.getContext('webgl', { alpha: true, antialias: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('no WebGL');
    this.gl = gl;
    const program = createProgram(gl, VERTEX, FRAGMENT);
    for (const name of 'uPZHvocr') this.uniforms[name] = gl.getUniformLocation(program, name);
    const attribute = (name: string) => gl.getAttribLocation(program, name);
    const upload = (values: BufferSource, usage: number = gl.STATIC_DRAW) => {
      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, values, usage);
      return buffer;
    };

    const colours = new Uint8Array(this.count * 3);
    this.swirl = new Float32Array(this.count * 4);
    const bell = () => (Math.random() + Math.random() + Math.random() - 1.5) * 0.28;
    for (let i = 0; i < this.count; i++) {
      colours.set(kindColour(data.categories[i]), i * 3);
      this.swirl.set([bell(), bell(), bell(), Math.random() * 0.45], i * 4);
    }
    this.positionBuffer = upload(this.positions);
    this.aAttribute = attribute('a');
    this.bAttribute = attribute('b');
    this.point(attribute('k'), upload(colours), 3, gl.UNSIGNED_BYTE, true);
    this.point(attribute('s'), upload(this.swirl), 4, gl.FLOAT, false);
    this.lit = new Float32Array(this.count);
    this.litBuffer = upload(this.lit, gl.DYNAMIC_DRAW);
    this.point(attribute('f'), this.litBuffer, 1, gl.FLOAT, false);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(11 / 255, 16 / 255, 24 / 255, 1);
    this.overlay = svg('svg', { 'aria-hidden': 'true' });
    host.append(this.overlay);
    this.watchSize();
    new IntersectionObserver(
      (entries) => {
        this.visible = entries[entries.length - 1].isIntersecting;
        this.kick();
      },
      { threshold: 0.01 },
    ).observe(host);
    this.watchDrag();
  }

  get onScreen(): boolean {
    return this.visible;
  }

  /** Adds a map that arrived after the first one. */
  setMap(slot: number, values: Int16Array<ArrayBuffer>): void {
    const offset = slot * this.count * 3;
    this.positions.set(values, offset);
    this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.positionBuffer);
    this.gl.bufferSubData(this.gl.ARRAY_BUFFER, offset * 2, values);
  }

  private point(location: number, buffer: WebGLBuffer, size: number, type: number, normalise: boolean, offset = 0): void {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, size, type, normalise, 0, offset);
  }

  // Canvas pixels = screen pixels, so nothing is scaled and nothing blurs. The browser's own device-pixel reading settles
  // rounding, but it can ignore display scaling, so it is used only when it agrees with the screen's density.
  private watchSize(): void {
    const cap = Math.min(7680, this.gl.getParameter(this.gl.MAX_TEXTURE_SIZE) || 4096);
    const observer = new ResizeObserver((entries) => {
      const entry = entries[entries.length - 1];
      const box = entry.devicePixelContentBoxSize?.[0];
      const density = devicePixelRatio || 1;
      const fit = (css: number, device: number) => (Math.abs(css * density - device) <= 2 ? device : Math.round(css * density));
      const width = fit(entry.contentRect.width, box?.inlineSize ?? -9);
      const height = fit(entry.contentRect.height, box?.blockSize ?? -9);
      const scale = Math.min(1, cap / Math.max(width, height, 1));
      this.pixelWidth = Math.round(width * scale);
      this.pixelHeight = Math.round(height * scale);
      this.kick();
    });
    try {
      observer.observe(this.canvas, { box: 'device-pixel-content-box' });
    } catch {
      observer.observe(this.canvas);
    }
  }

  private watchDrag(): void {
    let at: number | null = null;
    this.host.addEventListener('pointerdown', (event) => {
      if (event.target instanceof Element && event.target.closest('a,button,input,[role=separator],.panel')) return;
      at = event.clientX;
      this.host.setPointerCapture(event.pointerId);
    });
    this.host.addEventListener('pointermove', (event) => {
      if (at === null) return;
      this.yaw += (event.clientX - at) * 0.006;
      at = event.clientX;
      this.kick();
    });
    const release = () => {
      at = null;
    };
    this.host.addEventListener('pointerup', release);
    this.host.addEventListener('pointercancel', release);
  }

  /** Where word i is now, in map units. `settled` gives where it will be once the flight is over. */
  private at(i: number, settled = false): number[] {
    const own = this.swirl;
    const raw = this.positions;
    const k = settled ? 1 : ease5(clamp(this.progress * 1.45 - own[i * 4 + 3], 0, 1));
    return [0, 1, 2].map(
      (axis) =>
        (raw[(this.from * this.count + i) * 3 + axis] * (1 - k) + raw[(this.map * this.count + i) * 3 + axis] * k) / 8191 +
        own[i * 4 + axis] * Math.sin(Math.PI * k),
    );
  }

  fly(map: number): void {
    if (map === this.map) return;
    this.from = this.map;
    this.map = map;
    this.progress = calm.matches ? 1 : 0;
    this.kick();
  }

  /** Looks at the whole map (no arguments), or travels to a word and lights its neighbours. */
  look(word?: number, friends: number[] = []): void {
    this.lit.fill(0);
    if (word === undefined) {
      this.aim = { c: [0, 0, 0], z: 1 };
      this.dimAim = 0;
    } else {
      for (const k of [word, ...friends]) this.lit[k] = 1;
      // frame the word and its nearest neighbours, leaving out the three that sit furthest away
      const centre = this.at(word, true);
      const distance = (v: number[]) => Math.hypot(...v.map((x, axis) => x - centre[axis]));
      const kept = friends
        .map((k) => this.at(k, true))
        .sort((x, y) => distance(x) - distance(y))
        .slice(0, Math.max(1, friends.length - 3));
      const framed = [centre, ...kept];
      const middle = [0, 1, 2].map((axis) => (Math.min(...framed.map((v) => v[axis])) + Math.max(...framed.map((v) => v[axis]))) / 2);
      const far = Math.max(...framed.map((v) => Math.hypot(...v.map((x, axis) => x - middle[axis]))));
      this.aim = { c: middle, z: clamp(0.6 / far, 0.95, 4.4) };
      this.dimAim = 1;
    }
    this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.litBuffer);
    this.gl.bufferSubData(this.gl.ARRAY_BUFFER, 0, this.lit);
    if (calm.matches) this.jump();
    this.kick();
  }

  private jump(): void {
    this.cam = { c: [...this.aim.c], z: this.aim.z };
    this.dim = this.dimAim;
    this.area = [...this.areaAim];
  }

  room(...area: Area): void {
    this.areaAim = area;
    if (calm.matches) this.area = [...area];
    this.kick();
  }

  /** Names some words on the cloud. With `from`, lines run from that word to the others. */
  label(list: Label[], from?: number): void {
    for (const mark of this.marks) mark.name.remove();
    this.focus = from;
    this.overlay.replaceChildren();
    this.marks = list.map(({ i, cls }) => {
      const name = el('span', { className: `mark-w ${cls ?? ''}`, textContent: data.words[i], ariaHidden: 'true' });
      if (!cls) name.style.color = cssColour(kindColour(data.categories[i]));
      this.host.append(name);
      const line = svg('line');
      if (from !== undefined && i !== from) this.overlay.append(line);
      return { i, name, line, width: 0, height: 0, nudge: 0 };
    });
    this.kick();
  }

  private kick(): void {
    if (this.raf || !this.visible) return;
    this.raf = requestAnimationFrame((time) => {
      this.raf = 0;
      const seconds = Math.min(0.05, Math.max(0, (time - this.last) / 1000));
      this.last = time;
      this.step(seconds);
      this.draw();
      if (this.visible && (!calm.matches || this.progress < 1)) this.kick();
    });
  }

  private step(seconds: number): void {
    const k = 1 - Math.exp(-seconds * 2.6);
    const ease = (a: number, b: number) => a + (b - a) * k;
    for (let axis = 0; axis < 3; axis++) this.cam.c[axis] = ease(this.cam.c[axis], this.aim.c[axis]);
    this.cam.z = ease(this.cam.z, this.aim.z);
    this.dim = ease(this.dim, this.dimAim);
    this.area = [
      ease(this.area[0], this.areaAim[0]),
      ease(this.area[1], this.areaAim[1]),
      ease(this.area[2], this.areaAim[2]),
      ease(this.area[3], this.areaAim[3]),
    ];
    if (this.progress < 1) this.progress = Math.min(1, this.progress + seconds / (this.options.speed ?? 2.2));
    if (calm.matches) return;
    if (this.options.sway) this.yaw = Math.sin(this.last * 0.0005) * this.options.sway;
    else this.yaw += this.spin * seconds;
  }

  private view() {
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    const [left, top, right, bottom] = this.area;
    const f = Math.min(((bottom - top) * h) / (this.options.tall ?? 700), ((right - left) * w) / (this.options.broad ?? 900));
    return { w, h, f, ox: left + right - 1, oy: 1 - top - bottom, vx: (1366 * f * 2) / w, vy: (1098 * f * 2) / h };
  }

  /** Where word i is drawn, in pixels within the stage, or null when it is behind the viewer. */
  place(i: number, view = this.view()): [number, number] | null {
    const c = Math.cos(this.yaw);
    const s = Math.sin(this.yaw);
    const cp = Math.cos(this.pitch);
    const sp = Math.sin(this.pitch);
    const q = this.at(i).map((v, axis) => (v - this.cam.c[axis]) * this.cam.z);
    const x = c * q[0] + s * q[2];
    const b = -s * q[0] + c * q[2];
    const y = cp * q[1] - sp * b;
    const d = 2.9 - (sp * q[1] + cp * b);
    if (d < 0.35) return null;
    return [(view.w / 2) * (1 + (x / d) * view.vx + view.ox), (view.h / 2) * (1 - (y / d) * view.vy - view.oy)];
  }

  private draw(): void {
    const gl = this.gl;
    const canvas = this.canvas;
    const u = this.uniforms;
    if (!this.pixelWidth || !this.host.clientWidth) return;
    if (canvas.width !== this.pixelWidth || canvas.height !== this.pixelHeight) {
      canvas.width = this.pixelWidth;
      canvas.height = this.pixelHeight;
    }
    gl.viewport(0, 0, this.pixelWidth, this.pixelHeight);
    const view = this.view();
    this.point(this.aAttribute, this.positionBuffer, 3, gl.SHORT, true, this.from * this.count * 6);
    this.point(this.bAttribute, this.positionBuffer, 3, gl.SHORT, true, this.map * this.count * 6);
    gl.uniform1f(u.u, this.progress);
    gl.uniform1f(u.P, (this.pixelWidth / view.w) * clamp(view.f, 0.66, 3));
    gl.uniform1f(u.Z, this.cam.z);
    gl.uniform1f(u.H, this.dim);
    gl.uniform2f(u.v, view.vx, view.vy);
    gl.uniform2f(u.o, view.ox, view.oy);
    gl.uniform3fv(u.c, this.cam.c);
    gl.uniform4f(u.r, Math.cos(this.yaw), Math.sin(this.yaw), Math.cos(this.pitch), Math.sin(this.pitch));
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.POINTS, 0, this.count);
    if (this.marks.length) this.drawLabels(view);
  }

  private drawLabels(view: ReturnType<Cloud['view']>): void {
    const left = this.area[0] * view.w;
    const top = this.area[1] * view.h;
    const right = this.area[2] * view.w;
    const bottom = this.area[3] * view.h;
    const origin = this.focus === undefined ? null : this.place(this.focus, view);
    const used: number[][] = [];
    const still =
      this.progress > 0.86 && Math.abs(this.cam.z / this.aim.z - 1) < 0.09 && this.cam.c.every((v, axis) => Math.abs(v - this.aim.c[axis]) * this.aim.z < 0.09);
    // a neighbour that is out of sight is named at the edge, where its line leaves the picture
    const edge = (p: [number, number] | null): [number, number] | null => {
      if (!p || !origin || (p[0] >= left && p[0] <= right && p[1] >= top && p[1] <= bottom)) return p;
      const dx = p[0] - origin[0];
      const dy = p[1] - origin[1];
      const k = Math.min(
        dx > 0 ? (right - 14 - origin[0]) / dx : dx < 0 ? (left + 14 - origin[0]) / dx : 9,
        dy > 0 ? (bottom - 18 - origin[1]) / dy : dy < 0 ? (top + 18 - origin[1]) / dy : 9,
      );
      return k > 0 ? [origin[0] + dx * k, origin[1] + dy * k] : p;
    };
    for (const mark of this.marks) {
      const far = this.place(mark.i, view);
      const p = edge(far);
      mark.width ||= mark.name.offsetWidth;
      mark.height ||= mark.name.offsetHeight;
      const { width, height } = mark;
      const me = mark.i === this.focus;
      const x = p ? clamp(me ? p[0] - width / 2 : p[0] + 10, left + 6, right - width - 6) : 0;
      const y0 = p ? (me ? clamp(p[1] - height - 8, top + 4, bottom - height - 4) : p[1] - height / 2) : 0;
      // names that would collide step up or down a line, and keep their place once they have one
      const clash = (y: number) =>
        !p ||
        p[0] < left ||
        p[0] > right ||
        y < top + 2 ||
        y > bottom - height - 2 ||
        used.some((q) => x < q[0] + q[2] + 6 && x + width + 6 > q[0] && y < q[1] + q[3] && y + height > q[1]);
      let nudge = mark.nudge;
      if (origin && !me && clash(y0 + nudge)) nudge = [0, 23, -23, 46, -46, 69].find((k) => !clash(y0 + k)) ?? 0;
      mark.nudge = nudge;
      const y = y0 + nudge;
      const hit = !me && clash(y);
      mark.name.style.opacity = (hit || !still) && !me ? '0' : '1';
      if (p) mark.name.style.transform = `translate(${x}px,${clamp(y, top + 4, bottom - height - 4)}px)`;
      if (!hit || me) used.push([x, y, width, height]);
      if (origin && far && !me) {
        mark.line.setAttribute('x1', String(origin[0]));
        mark.line.setAttribute('y1', String(origin[1]));
        mark.line.setAttribute('x2', String(far[0]));
        mark.line.setAttribute('y2', String(far[1]));
      }
    }
  }
}
