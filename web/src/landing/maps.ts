// One 3D word map on the maps page.
import { kindColour } from './cloud';
import { calm, createProgram, el, pixelRatio, setAttributes, svg } from './core';
import { data, loadMap, selection } from './store';

const VERTEX = `attribute vec3 a;attribute vec3 k;uniform vec3 c;uniform vec4 r;uniform vec3 v;uniform float D;varying vec4 q;varying float z;
  void main(){vec3 p=a-c;p=vec3(r.x*p.x+r.y*p.z,p.y,-r.y*p.x+r.x*p.z);p=vec3(p.x,r.z*p.y-r.w*p.z,r.w*p.y+r.z*p.z);float d=2.6-p.z*v.z*.55;float s=v.z*2.6/max(d,.2);
  gl_Position=vec4(p.x*s*v.x,p.y*s*v.y,0.,1.);gl_PointSize=clamp(1.55*pow(v.z,.45)*2.6/max(d,.4),1.1,7.)*D+1.;z=gl_PointSize;q=vec4(k,clamp(1.02-d*.24,.14,.72));if(d<.35)q.a=0.;}`;
const FRAGMENT =
  'precision highp float;varying vec4 q;varying float z;void main(){float e=clamp((.5-length(gl_PointCoord-.5))*z,0.,1.);if(e<=0.)discard;gl_FragColor=vec4(q.rgb,1.)*(q.a*e);}';

/** The kind colour of every word, as the 0..1 channels a shader takes. */
export function wordColours(): Float32Array<ArrayBuffer> {
  const colours = new Float32Array(data.words.length * 3);
  for (let i = 0; i < data.words.length; i++) {
    colours.set(
      kindColour(data.categories[i]).map((v) => v / 255),
      i * 3,
    );
  }
  return colours;
}

interface Drawing {
  gl: WebGLRenderingContext;
  positions: WebGLBuffer;
  uniform: (name: string) => WebGLUniformLocation | null;
}

export class WordMap {
  /** 0 for the first model, 1 for the second. */
  readonly side: number;
  /** The line under the map that names the closest word. */
  readonly near: HTMLParagraphElement;
  private yaw: number;
  private pitch = 0.3;
  private zoom = 1;
  private targetZoom = 1;
  private centre = [0, 0, 0];
  private target = [0, 0, 0];
  private held = false;
  private visible = false;
  private shown = false;
  /** Frames left of the glide towards a new word. */
  private moving = 0;
  private raf = 0;
  private wanted = '';
  private model = -1;
  private word = 0;
  private positions: Int16Array | null = null;
  private neighbours: number[] = [];
  private readonly select: HTMLSelectElement;
  private readonly stage = el('div', { className: 'stage' });
  private readonly canvas = el('canvas');
  private readonly overlay = svg('svg');
  private readonly labels: HTMLSpanElement[];
  private readonly drawing: Drawing | null;

  constructor(host: HTMLElement, side: number) {
    this.side = side;
    this.yaw = 0.5 + side * 0.6;
    this.select = el('select', { ariaLabel: side ? 'Second model' : 'First model' });
    data.models.forEach((model, i) => {
      this.select.append(new Option(model.name, String(i)));
    });
    // a group, not an image, because the zoom buttons live inside it
    this.stage.setAttribute('role', 'group');
    this.stage.append(this.canvas);
    this.overlay.innerHTML = `${'<line/>'.repeat(10)}${'<circle r="4"/>'.repeat(10)}<circle class="me" r="7"/>`;
    this.stage.append(this.overlay);
    this.labels = Array.from({ length: 8 }, (_, i) => {
      const label = el('span', { className: `lab${i ? '' : ' me'}` });
      this.stage.append(label);
      return label;
    });
    this.near = el('p', { className: 'near' });
    host.append(el('div', { className: 'map' }, this.select, this.stage, this.near));
    const zoomButton = (text: string, label: string, factor: number) =>
      el('button', {
        type: 'button',
        textContent: text,
        ariaLabel: label,
        onclick: () => {
          this.zoom = Math.max(0.6, Math.min(9, this.zoom * factor));
          this.kick();
        },
      });
    this.stage.append(el('div', { className: 'zoom' }, zoomButton('−', 'Zoom out', 0.7), zoomButton('+', 'Zoom in', 1.45)));
    this.watchDrag();
    new IntersectionObserver((entries) => {
      this.visible = entries[entries.length - 1].isIntersecting;
      this.kick();
    }).observe(this.stage);
    new ResizeObserver(() => this.kick()).observe(this.stage);
    this.drawing = this.createDrawing();
  }

  /** Calls `onPick` when the visitor chooses another model. */
  onModelChange(onPick: (model: number) => void): void {
    this.select.onchange = () => onPick(Number(this.select.value));
  }

  private watchDrag(): void {
    let from: [number, number] | null = null;
    this.stage.addEventListener('pointerdown', (event) => {
      if (event.target instanceof Element && event.target.closest('button')) return;
      from = [event.clientX, event.clientY];
      this.stage.setPointerCapture(event.pointerId);
      this.held = true;
    });
    this.stage.addEventListener('pointermove', (event) => {
      if (!from) return;
      this.yaw += (event.clientX - from[0]) * 0.008;
      // a finger moving up or down is scrolling the page, so only a mouse tilts the map
      if (event.pointerType === 'mouse') this.pitch = Math.max(-1.4, Math.min(1.4, this.pitch + (event.clientY - from[1]) * 0.008));
      from = [event.clientX, event.clientY];
      this.kick();
    });
    const release = () => {
      from = null;
      this.held = false;
    };
    this.stage.addEventListener('pointerup', release);
    this.stage.addEventListener('pointercancel', release);
  }

  private createDrawing(): Drawing | null {
    const gl = this.canvas.getContext('webgl', { alpha: true, antialias: false, premultipliedAlpha: true });
    if (!gl) {
      this.near.textContent = 'This browser can’t draw the 3D map.';
      return null;
    }
    const program = createProgram(gl, VERTEX, FRAGMENT);
    const attribute = (name: string, values?: Float32Array<ArrayBuffer>) => {
      const buffer = gl.createBuffer();
      const location = gl.getAttribLocation(program, name);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      if (values) gl.bufferData(gl.ARRAY_BUFFER, values, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, 3, gl.FLOAT, false, 0, 0);
      return buffer;
    };
    attribute('k', wordColours());
    const positions = attribute('a');
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    return { gl, positions, uniform: (name) => gl.getUniformLocation(program, name) };
  }

  private point(i: number): number[] {
    const x = this.positions;
    return x ? [x[i * 3] / 32767, x[i * 3 + 1] / 32767, x[i * 3 + 2] / 32767] : [0, 0, 0];
  }

  /** Shows a word on a model's map, with its neighbours in that model. */
  async show(model: number, word: number, near: number[][]): Promise<void> {
    this.select.value = String(model);
    const wanted = `${model}:${word}`;
    this.wanted = wanted;
    const positions = await loadMap(model);
    if (this.wanted !== wanted) return;
    const same = this.model === model;
    this.model = model;
    this.word = word;
    this.positions = positions;
    this.neighbours = near[model];
    if (this.drawing && !same) {
      const { gl, positions: buffer } = this.drawing;
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        Float32Array.from(positions, (v) => v / 32767),
        gl.STATIC_DRAW,
      );
    }
    const me = this.point(word);
    const closest = this.neighbours.slice(0, 7).map((i) => this.point(i));
    const middle = [0, 1, 2].map((axis) => (me[axis] * 2 + closest.reduce((sum, q) => sum + q[axis], 0) / closest.length) / 3);
    const radius = closest.map((q) => Math.hypot(q[0] - me[0], q[1] - me[1], q[2] - me[2])).sort((p, q) => p - q)[4] || 0.2;
    this.target = middle;
    this.targetZoom = Math.max(1.25, Math.min(3.4, 0.62 / radius));
    if (calm.matches || !this.shown) {
      this.centre = middle;
      this.zoom = this.targetZoom;
    }
    this.shown = true;
    const { words } = data;
    this.near.replaceChildren('Closest: ', el('b', { textContent: words[this.neighbours[0]] }));
    const list = this.neighbours.map((i) => words[i]).join(', ');
    this.stage.ariaLabel = `3D map of ${words.length.toLocaleString('en-US')} words in ${data.models[model].name}. Closest to ${words[word]}: ${list}.`;
    this.labels.forEach((label, k) => {
      label.textContent = k ? words[this.neighbours[k - 1]] : words[word];
    });
    this.moving = 60;
    if (this.visible) this.kick();
    else this.draw();
  }

  private kick(): void {
    if (this.raf || !this.visible || !this.positions) return;
    this.raf = requestAnimationFrame(() => {
      this.raf = 0;
      this.draw();
    });
  }

  private draw(): void {
    const w = this.stage.clientWidth;
    const h = this.stage.clientHeight;
    const ratio = pixelRatio();
    if (!w) return;
    if (this.moving > 0) {
      this.moving--;
      for (let axis = 0; axis < 3; axis++) this.centre[axis] += (this.target[axis] - this.centre[axis]) * 0.1;
      this.zoom += (this.targetZoom - this.zoom) * 0.1;
    }
    if (!calm.matches && !this.held) this.yaw += 0.0011;
    const cy = Math.cos(this.yaw);
    const sy = Math.sin(this.yaw);
    const cp = Math.cos(this.pitch);
    const sp = Math.sin(this.pitch);
    const side = Math.min(w, h) * 0.86;
    const vx = side / w;
    const vy = side / h;
    if (this.drawing) {
      const { gl, uniform } = this.drawing;
      if (this.canvas.width !== ((w * ratio) | 0) || this.canvas.height !== ((h * ratio) | 0)) {
        this.canvas.width = w * ratio;
        this.canvas.height = h * ratio;
      }
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform1f(uniform('D'), ratio);
      gl.uniform3fv(uniform('c'), this.centre);
      gl.uniform4f(uniform('r'), cy, sy, cp, sp);
      gl.uniform3f(uniform('v'), vx, vy, this.zoom);
      gl.drawArrays(gl.POINTS, 0, data.words.length);
    }
    // the same projection as the shader, for the lines and names drawn over it
    const project = (i: number): [number, number] => {
      const a = this.point(i).map((v, axis) => v - this.centre[axis]);
      const x = cy * a[0] + sy * a[2];
      const back = -sy * a[0] + cy * a[2];
      const y = cp * a[1] - sp * back;
      const z = sp * a[1] + cp * back;
      const s = (this.zoom * 2.6) / Math.max(2.6 - z * this.zoom * 0.55, 0.2);
      return [(w / 2) * (1 + x * s * vx), (h / 2) * (1 - y * s * vy)];
    };
    this.drawLines(project);
    this.placeLabels(project, w, h);
    if (this.visible && (!calm.matches || this.moving > 0)) this.kick();
  }

  private drawLines(project: (i: number) => [number, number]): void {
    const origin = project(this.word);
    const shapes = this.overlay.children;
    for (let k = 0; k < 10; k++) {
      const end = project(this.neighbours[k]);
      setAttributes(shapes[k], { x1: origin[0], y1: origin[1], x2: end[0], y2: end[1] });
      setAttributes(shapes[10 + k], { cx: end[0], cy: end[1] });
    }
    setAttributes(shapes[20], { cx: origin[0], cy: origin[1] });
  }

  private placeLabels(project: (i: number) => [number, number], w: number, h: number): void {
    const used: number[][] = [];
    this.labels.forEach((label, k) => {
      const [px, py] = project(k ? this.neighbours[k - 1] : this.word);
      const width = label.offsetWidth;
      const height = k ? 26 : 42;
      const x = Math.max(0, Math.min(w - width, px + 9));
      const y = py - height / 2;
      const hit =
        px < 0 ||
        px > w ||
        y < 0 ||
        y > h - height - (x + width > w - 104 ? 54 : 0) ||
        used.some((u) => x < u[0] + u[2] + 5 && x + width + 5 > u[0] && y < u[1] + u[3] + 2 && y + height + 2 > u[1]);
      label.style.visibility = hit && k ? 'hidden' : 'visible';
      if (!hit || !k) {
        used.push([x, y, width, height]);
        label.style.transform = `translate(${x}px,${Math.max(0, Math.min(h - height, y))}px)`;
      }
    });
  }
}

/** The two maps of the page, made the first time they are needed. */
export function createMaps(host: HTMLElement, redraw: () => void): WordMap[] {
  return [0, 1].map((side) => {
    const map = new WordMap(host, side);
    map.onModelChange((model) => {
      if (side) selection.mapB = model;
      else selection.mapA = model;
      redraw();
    });
    return map;
  });
}
