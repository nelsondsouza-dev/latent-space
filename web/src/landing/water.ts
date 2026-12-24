// The water in Journey: one flat sheet that runs from the far shore to your feet. It mirrors the sky, carries the sun's
// path when there is a sun, and catches small flat glints, so it sits with the drawn mountains and not on top of them.
import { calm, createProgram, pixelRatio } from './core';

const VERTEX = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
const FRAGMENT = `precision highp float;uniform vec2 R;uniform float T,sun,D;uniform vec3 sky,deep,glint;
 float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
 float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1.,0.)),f.x),mix(h(i+vec2(0.,1.)),h(i+vec2(1.,1.)),f.x),f.y);}
 void main(){float y=1.-gl_FragCoord.y/R.y,x=(gl_FragCoord.x-.5*R.x)/D;float z=1./(y+.12);vec2 q=vec2(x*z*.0034,-9.*log(y+.05));
 float a=n(vec2(q.x*1.7+T*.05,q.y*2.1+T*.3)),b=n(vec2(q.x*4.3-T*.07,q.y*4.9+T*.42)),w=a*.6+b*.4;
 vec3 c=mix(sky,deep,smoothstep(-.06,.62,y+(w-.5)*.12));
 // long flat glints, thinner towards the far shore
 float s=smoothstep(.73,.76,w)*(1.-smoothstep(.0,.8,y));c=mix(c,glint,s*.3);
 // the sun's path widens as it comes towards you
 float half_=mix(26.,150.,y)*(.7+.6*w),path=1.-smoothstep(half_*.35,half_,abs(x+(w-.5)*60.*y));float t=smoothstep(.44,.6,w+path*.16)*path;c=mix(c,mix(glint,vec3(1.,.93,.76),sun),t*(.16+.6*sun)*(1.-.75*y));
 gl_FragColor=vec4(c,1.);}`;

export interface Water {
  /** Eases towards these colours (0..255 channels) and this much sun (0..1). */
  to: (sky: number[], deep: number[], glint: number[], sun: number) => void;
}

export function water(canvas: HTMLCanvasElement): Water {
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false });
  if (!gl) return { to() {} };
  const program = createProgram(gl, VERTEX, FRAGMENT);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const location = gl.getAttribLocation(program, 'a');
  gl.enableVertexAttribArray(location);
  gl.vertexAttribPointer(location, 2, gl.FLOAT, false, 0, 0);
  const uniform = (name: string) => gl.getUniformLocation(program, name);
  const u = {
    R: uniform('R'),
    T: uniform('T'),
    sun: uniform('sun'),
    D: uniform('D'),
    sky: uniform('sky'),
    deep: uniform('deep'),
    glint: uniform('glint'),
  };
  let visible = false;
  let raf = 0;
  let last = 0;
  let now: number[] | null = null;
  let aim: number[] | null = null;

  function kick(): void {
    if (!raf) raf = requestAnimationFrame(draw);
  }

  function draw(time: number): void {
    raf = 0;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!gl || !w || !aim) return;
    let ratio = Math.min(pixelRatio(), 2.5);
    ratio *= Math.min(1, Math.sqrt(6e6 / (w * h * ratio * ratio)));
    const width = Math.round(w * ratio);
    const height = Math.round(h * ratio);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      gl.viewport(0, 0, width, height);
    }
    const seconds = Math.min(0.05, (time - last) / 1000 || 0);
    const k = calm.matches ? 1 : 1 - Math.exp(-seconds * 2.2);
    last = time;
    const target = aim;
    now ??= target.slice();
    now = now.map((v, i) => v + (target[i] - v) * k);
    gl.uniform2f(u.R, width, height);
    gl.uniform1f(u.D, ratio);
    gl.uniform1f(u.T, calm.matches ? 4 : time / 1000);
    gl.uniform1f(u.sun, now[9]);
    gl.uniform3f(u.sky, now[0], now[1], now[2]);
    gl.uniform3f(u.deep, now[3], now[4], now[5]);
    gl.uniform3f(u.glint, now[6], now[7], now[8]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (visible && !calm.matches) kick();
  }

  new IntersectionObserver((entries) => {
    visible = entries[entries.length - 1].isIntersecting;
    if (visible) kick();
  }).observe(canvas);
  new ResizeObserver(kick).observe(canvas);
  return {
    to(sky, deep, glint, sun) {
      aim = [...sky, ...deep, ...glint].map((v) => v / 255).concat(sun);
      kick();
    },
  };
}
