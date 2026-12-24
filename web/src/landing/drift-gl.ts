// The WebGL layer of the open source page: every word as a point between two maps, and the faint lines.
import { createProgram } from './core';
import { wordColours } from './maps';
import { data } from './store';

const VERTEX = `attribute vec3 a,b,k;attribute float e;uniform vec3 c;uniform mat3 r;uniform vec4 v;uniform vec2 o;uniform float t,D,L;varying vec4 q;varying float z;
 void main(){vec3 p=r*(mix(a,b,t*e)-c);float s=v.z*4./max(4.-p.z,.4);
 gl_Position=vec4(o.x+p.x*s*v.x,o.y+p.y*s*v.y,0.,1.);gl_PointSize=clamp(1.2+.14*s,1.2,3.2)*D+1.;z=gl_PointSize;q=vec4(k,L>.5?.15*e:clamp(.56+p.z*.3,.2,.9));q.a*=smoothstep(v.w,v.w+.16,gl_Position.x);}`;
const FRAGMENT =
  'precision highp float;varying vec4 q;varying float z;uniform float L;void main(){float e=L>.5?1.:clamp((.5-length(gl_PointCoord-.5))*z,0.,1.);if(e<=0.)discard;gl_FragColor=vec4(q.rgb,1.)*(q.a*e);}';

export interface Frame {
  centre: number[];
  rotation: number[];
  view: [number, number, number, number];
  origin: [number, number];
  t: number;
  ratio: number;
  width: number;
  height: number;
}

type Name = 'a' | 'b' | 'k' | 'la' | 'lb' | 'lk' | 'le';

export interface Layer {
  /** Loads two maps, and the words whose lines run between them. */
  load: (from: Int16Array, to: Int16Array, ids: number[]) => void;
  draw: (frame: Frame) => void;
}

export function createLayer(canvas: HTMLCanvasElement): Layer | null {
  const gl = canvas.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: true });
  if (!gl) return null;
  const program = createProgram(gl, VERTEX, FRAGMENT);
  const uniform = (name: string) => gl.getUniformLocation(program, name);
  const u = { c: uniform('c'), r: uniform('r'), v: uniform('v'), o: uniform('o'), t: uniform('t'), D: uniform('D'), L: uniform('L') };
  const buffers: Record<Name, WebGLBuffer> = {
    a: gl.createBuffer(),
    b: gl.createBuffer(),
    k: gl.createBuffer(),
    la: gl.createBuffer(),
    lb: gl.createBuffer(),
    lk: gl.createBuffer(),
    le: gl.createBuffer(),
  };
  const put = (name: Name, values: Float32Array<ArrayBuffer>) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers[name]);
    gl.bufferData(gl.ARRAY_BUFFER, values, gl.STATIC_DRAW);
  };
  const use = (attribute: string, name: Name | null, size = 1) => {
    const location = gl.getAttribLocation(program, attribute);
    if (!name) {
      gl.disableVertexAttribArray(location);
      gl.vertexAttrib1f(location, 1);
      return;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers[name]);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0);
  };
  const colours = wordColours();
  put('k', colours);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  let lines = 0;

  return {
    load(from, to, ids) {
      const a = Float32Array.from(from, (v) => v / 32767);
      const b = Float32Array.from(to, (v) => v / 32767);
      put('a', a);
      put('b', b);
      // a line is two vertices at the same word: one stays on the first map, the other travels
      const la = new Float32Array(ids.length * 6);
      const lb = la.slice();
      const lk = la.slice();
      const le = new Float32Array(ids.length * 2);
      ids.forEach((word, j) => {
        for (const end of [0, 3]) {
          la.set(a.subarray(word * 3, word * 3 + 3), j * 6 + end);
          lb.set(b.subarray(word * 3, word * 3 + 3), j * 6 + end);
          lk.set(colours.subarray(word * 3, word * 3 + 3), j * 6 + end);
        }
        le[j * 2 + 1] = 1;
      });
      lines = ids.length * 2;
      put('la', la);
      put('lb', lb);
      put('lk', lk);
      put('le', le);
    },
    draw(frame) {
      if (canvas.width !== ((frame.width * frame.ratio) | 0) || canvas.height !== ((frame.height * frame.ratio) | 0)) {
        canvas.width = frame.width * frame.ratio;
        canvas.height = frame.height * frame.ratio;
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform3fv(u.c, frame.centre);
      gl.uniformMatrix3fv(u.r, false, frame.rotation);
      gl.uniform4f(u.v, ...frame.view);
      gl.uniform2f(u.o, ...frame.origin);
      gl.uniform1f(u.t, frame.t);
      gl.uniform1f(u.D, frame.ratio);
      gl.uniform1f(u.L, 1);
      use('a', 'la', 3);
      use('b', 'lb', 3);
      use('k', 'lk', 3);
      use('e', 'le', 1);
      gl.drawArrays(gl.LINES, 0, lines);
      gl.uniform1f(u.L, 0);
      use('a', 'a', 3);
      use('b', 'b', 3);
      use('k', 'k', 3);
      use('e', null);
      gl.drawArrays(gl.POINTS, 0, data.words.length);
    },
  };
}
