import type { Cloud } from './cloud';
import type { Camera } from './math';

const VERT = `#version 300 es
layout(location = 0) in vec4 aFromDelay;
layout(location = 1) in vec3 aTo;
layout(location = 2) in vec4 aTint;

uniform mat4 uView;
uniform mat4 uProj;
uniform float uDpr;
uniform float uX;
uniform float uTime;
uniform float uDist;
uniform float uPx;
uniform float uDrift;
uniform float uHover;
uniform float uHoverMix;
uniform float uFocus;
uniform float uMaxPoint;

out float vNear;
out float vBright;
out vec3 vColor;
out float vSelected;
out float vAa;
out float vRadius;

float hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}

void main() {
  float id = float(gl_VertexID);
  float e = clamp((uX - aFromDelay.w * 0.34) / 0.66, 0.0, 1.0);
  vec3 phase = vec3(hash11(id), hash11(id + 7919.0), hash11(id + 104729.0)) * 6.2831853;
  vec3 drift = vec3(
    sin(uTime * 0.31 + phase.x),
    sin(uTime * 0.27 + phase.y),
    sin(uTime * 0.37 + phase.z)
  ) * (uDrift * 0.006);
  float breath = uDrift * (sin(uTime * 0.35) * 0.008) + 1.0;
  float flight = e * (1.0 - e);
  vec3 delta = aTo - aFromDelay.xyz;
  vec3 bend = vec3(-delta.y, delta.x, 0.0) * (flight * 1.28);
  vec3 pos = (mix(aFromDelay.xyz, aTo, e) + bend) * breath + drift;

  vec4 viewPos = uView * vec4(pos, 1.0);
  float depth = -viewPos.z;
  float near = 1.0 - smoothstep(uDist - 0.95, uDist + 1.05, depth);
  float hovered = (abs(id - uHover) < 0.5 ? 1.0 : 0.0) * uHoverMix;
  float glow = aTint.w;
  float sizeGlow = mix(1.0, mix(0.75, 2.4, glow), uFocus);
  float px = uPx * (flight * 1.1 + 1.0) * (near * 0.75 + 0.6) * sizeGlow * (hovered * 1.6 + 1.0);

  vNear = near;
  vBright = mix(1.0, mix(0.35, 2.4, glow), uFocus) + hovered * 2.0;
  vColor = aTint.rgb;
  vSelected = clamp(glow * uFocus + hovered, 0.0, 1.0);
  vAa = clamp(1.12 / (px * uDpr), 0.02, 0.55);
  vRadius = clamp(1.26 / px, 0.435, 0.56);

  gl_Position = uProj * viewPos;
  gl_PointSize = min(px * uDpr, uMaxPoint);
}
`;

const FRAG = `#version 300 es
precision highp float;

uniform float uFade;

in float vNear;
in float vBright;
in vec3 vColor;
in float vSelected;
in float vAa;
in float vRadius;

out vec4 fragColor;

vec3 linearToSrgb(vec3 c) {
  vec3 clamped = max(c, vec3(0.0));
  vec3 lo = clamped * 12.92;
  vec3 hi = 1.055 * pow(clamped, vec3(1.0 / 2.4)) - 0.055;
  return mix(lo, hi, step(vec3(0.0031308), clamped));
}

void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  if (d > 1.0) discard;
  float core = 1.0 - smoothstep(vRadius - vAa, vRadius + vAa, d);
  float power = vNear * 0.57 + 0.41;
  float halo = exp(d * d * -3.6) * (1.0 - smoothstep(0.8, 1.0, d)) * vSelected;
  float alpha = clamp(core * power + halo * 0.48, 0.0, 1.0) * uFade;
  float highlight = exp(d * d * -19.0) * vSelected * 0.66;
  vec3 tint = mix(vColor, vec3(1.0), highlight);
  vec3 encoded = linearToSrgb(tint * vBright);
  fragColor = vec4(encoded * alpha, alpha);
}
`;

function compileShader(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('Failed to create shader');
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader) ?? 'Shader compile error';
    gl.deleteShader(shader);
    throw new Error(info);
  }
  return shader;
}

function createProgram(gl: WebGL2RenderingContext): WebGLProgram {
  const vs = compileShader(gl, gl.VERTEX_SHADER, VERT);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG);
  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    throw new Error('Failed to create program');
  }
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(program) ?? 'Program link error';
    gl.deleteProgram(program);
    throw new Error(info);
  }
  return program;
}

export class CloudRenderer {
  onDeviceLost?: () => void;

  private gl: WebGL2RenderingContext;
  private program: WebGLProgram;
  private vao: WebGLVertexArrayObject;
  private startBuf: WebGLBuffer;
  private targetBuf: WebGLBuffer;
  private tintBuf: WebGLBuffer;

  private uView: WebGLUniformLocation | null;
  private uProj: WebGLUniformLocation | null;
  private uDpr: WebGLUniformLocation | null;
  private uX: WebGLUniformLocation | null;
  private uTime: WebGLUniformLocation | null;
  private uDist: WebGLUniformLocation | null;
  private uPx: WebGLUniformLocation | null;
  private uFade: WebGLUniformLocation | null;
  private uDrift: WebGLUniformLocation | null;
  private uHover: WebGLUniformLocation | null;
  private uHoverMix: WebGLUniformLocation | null;
  private uFocus: WebGLUniformLocation | null;
  private uMaxPoint: WebGLUniformLocation | null;
  private maxPointSize: number;

  private dpr = 1;
  private allocatedCount = -1;
  private startVer = -1;
  private targetVer = -1;
  private tintVer = -1;

  private rafId = 0;
  private loopCb: (() => void) | null = null;
  private disposed = false;

  private readonly onLost = (e: Event) => {
    e.preventDefault();
    this.onDeviceLost?.();
  };

  constructor(private canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', {
      antialias: false,
      alpha: true,
      premultipliedAlpha: true,
      preserveDrawingBuffer: false,
    });
    if (!gl) throw new Error('WebGL2 context unavailable');
    this.gl = gl;
    canvas.addEventListener('webglcontextlost', this.onLost);

    const range = gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE) as Float32Array | null;
    this.maxPointSize = range && range.length >= 2 ? range[1] : 64;

    this.program = createProgram(gl);
    gl.useProgram(this.program);

    this.uView = gl.getUniformLocation(this.program, 'uView');
    this.uProj = gl.getUniformLocation(this.program, 'uProj');
    this.uDpr = gl.getUniformLocation(this.program, 'uDpr');
    this.uX = gl.getUniformLocation(this.program, 'uX');
    this.uTime = gl.getUniformLocation(this.program, 'uTime');
    this.uDist = gl.getUniformLocation(this.program, 'uDist');
    this.uPx = gl.getUniformLocation(this.program, 'uPx');
    this.uFade = gl.getUniformLocation(this.program, 'uFade');
    this.uDrift = gl.getUniformLocation(this.program, 'uDrift');
    this.uHover = gl.getUniformLocation(this.program, 'uHover');
    this.uHoverMix = gl.getUniformLocation(this.program, 'uHoverMix');
    this.uFocus = gl.getUniformLocation(this.program, 'uFocus');
    this.uMaxPoint = gl.getUniformLocation(this.program, 'uMaxPoint');

    const vao = gl.createVertexArray();
    const startBuf = gl.createBuffer();
    const targetBuf = gl.createBuffer();
    const tintBuf = gl.createBuffer();
    if (!vao || !startBuf || !targetBuf || !tintBuf) {
      throw new Error('Failed to allocate WebGL2 buffers');
    }
    this.vao = vao;
    this.startBuf = startBuf;
    this.targetBuf = targetBuf;
    this.tintBuf = tintBuf;

    gl.bindVertexArray(vao);

    gl.bindBuffer(gl.ARRAY_BUFFER, startBuf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, targetBuf);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, tintBuf);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 0, 0);

    gl.bindVertexArray(null);

    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.FUNC_ADD);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_COLOR);
    gl.clearColor(0, 0, 0, 0);
  }

  setPixelRatio(dpr: number): void {
    this.dpr = dpr;
  }

  setSize(w: number, h: number): void {
    const width = Math.round(w * this.dpr);
    const height = Math.round(h * this.dpr);
    this.canvas.width = width;
    this.canvas.height = height;
    this.gl.viewport(0, 0, width, height);
  }

  render(cloud: Cloud, camera: Camera): void {
    const { gl } = this;
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (cloud.count === 0) return;

    if (this.allocatedCount !== cloud.count) {
      this.allocatedCount = cloud.count;
      gl.bindBuffer(gl.ARRAY_BUFFER, this.startBuf);
      gl.bufferData(gl.ARRAY_BUFFER, cloud.startData, gl.DYNAMIC_DRAW);
      this.startVer = cloud.startVer;

      gl.bindBuffer(gl.ARRAY_BUFFER, this.targetBuf);
      gl.bufferData(gl.ARRAY_BUFFER, cloud.targetData, gl.DYNAMIC_DRAW);
      this.targetVer = cloud.targetVer;

      gl.bindBuffer(gl.ARRAY_BUFFER, this.tintBuf);
      gl.bufferData(gl.ARRAY_BUFFER, cloud.tintData, gl.DYNAMIC_DRAW);
      this.tintVer = cloud.tintVer;
    } else {
      if (this.startVer !== cloud.startVer) {
        gl.bindBuffer(gl.ARRAY_BUFFER, this.startBuf);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, cloud.startData);
        this.startVer = cloud.startVer;
      }
      if (this.targetVer !== cloud.targetVer) {
        gl.bindBuffer(gl.ARRAY_BUFFER, this.targetBuf);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, cloud.targetData);
        this.targetVer = cloud.targetVer;
      }
      if (this.tintVer !== cloud.tintVer) {
        gl.bindBuffer(gl.ARRAY_BUFFER, this.tintBuf);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, cloud.tintData);
        this.tintVer = cloud.tintVer;
      }
    }

    gl.useProgram(this.program);
    gl.uniformMatrix4fv(this.uView, false, camera.matrixWorldInverse.elements);
    gl.uniformMatrix4fv(this.uProj, false, camera.projectionMatrix.elements);
    gl.uniform1f(this.uDpr, cloud.uDpr.value);
    gl.uniform1f(this.uX, cloud.uX.value);
    gl.uniform1f(this.uTime, cloud.uTime.value);
    gl.uniform1f(this.uDist, cloud.uDist.value);
    gl.uniform1f(this.uPx, cloud.uPx.value);
    gl.uniform1f(this.uFade, cloud.uFade.value);
    gl.uniform1f(this.uDrift, cloud.uDrift.value);
    gl.uniform1f(this.uHover, cloud.uHover.value);
    gl.uniform1f(this.uHoverMix, cloud.uHoverMix.value);
    gl.uniform1f(this.uFocus, cloud.uFocus.value);
    gl.uniform1f(this.uMaxPoint, this.maxPointSize);

    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.POINTS, 0, cloud.count);
  }

  setAnimationLoop(cb: (() => void) | null): void {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    this.loopCb = cb;
    if (!cb || this.disposed) return;
    const tick = () => {
      if (this.disposed || this.loopCb !== cb) return;
      cb();
      if (!this.disposed && this.loopCb === cb) {
        this.rafId = requestAnimationFrame(tick);
      }
    };
    this.rafId = requestAnimationFrame(tick);
  }

  dispose(): void {
    this.disposed = true;
    this.setAnimationLoop(null);
    this.canvas.removeEventListener('webglcontextlost', this.onLost);
    const { gl } = this;
    gl.deleteBuffer(this.startBuf);
    gl.deleteBuffer(this.targetBuf);
    gl.deleteBuffer(this.tintBuf);
    gl.deleteVertexArray(this.vao);
    gl.deleteProgram(this.program);
  }
}
