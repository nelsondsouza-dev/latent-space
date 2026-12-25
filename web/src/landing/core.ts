// Shared by every part of the page: DOM helpers, small maths, and the one visual rule (heavier = more agreement).
import { requireEl } from '../dom';

export const REPO = 'https://github.com/nelsondsouza-dev/latent-space';
export const KOFI = 'https://ko-fi.com/nelsondsouza';
export const PORTFOLIO = 'https://www.nelsondsouza.dev';

/** The visitor asked for less motion. Read `.matches` each time, so a change applies at once. */
export const calm = matchMedia('(prefers-reduced-motion: reduce)');

/** Device pixels per CSS pixel, capped so a canvas never grows past 8K wide. */
export function pixelRatio(): number {
  return Math.min(Math.max(devicePixelRatio || 1, 1), 7680 / Math.max(innerWidth, 1));
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function random(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

export const $ = requireEl;

export function all<T extends Element = HTMLElement>(selector: string, root: ParentNode = document): T[] {
  return [...root.querySelectorAll<T>(selector)];
}

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const element = Object.assign(document.createElement(tag), props);
  element.append(...children);
  return element;
}

export function setAttributes(element: Element, attributes: Record<string, string | number>): void {
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, String(value));
}

export function svg<K extends keyof SVGElementTagNameMap>(tag: K, attributes: Record<string, string | number> = {}): SVGElementTagNameMap[K] {
  const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
  setAttributes(element, attributes);
  return element;
}

// The rule the whole site shares: a share of agreement (0..1) becomes font weight (200..900).
export function weight(share: number): string {
  return String(Math.round(200 + 700 * clamp(share, 0, 1)));
}

// Puts a word or number on the page thin, then lets it gain weight when it is seen.
const fatten = new IntersectionObserver(
  (entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting || !(entry.target instanceof HTMLElement)) continue;
      entry.target.style.fontWeight = entry.target.dataset.w ?? '';
      fatten.unobserve(entry.target);
    }
  },
  { threshold: 0.3 },
);

export function living(tag: 'span' | 'p', text: string, share: number, className: string): HTMLElement {
  const element: HTMLElement = el(tag);
  element.className = `living ${className}`;
  element.textContent = text;
  element.dataset.w = weight(share);
  if (calm.matches) element.style.fontWeight = weight(share);
  else {
    element.style.fontWeight = '200';
    fatten.observe(element);
  }
  return element;
}

/** Runs `callback` once, the first time enough of the element is on screen. */
export function onView(element: Element, callback: () => void, threshold = 0.35): void {
  const observer = new IntersectionObserver(
    (entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        observer.disconnect();
        callback();
      }
    },
    { threshold },
  );
  observer.observe(element);
}

/** A WebGL program from two shader sources. A shader that does not compile is a bug, so it throws. */
export function createProgram(gl: WebGLRenderingContext, vertex: string, fragment: string): WebGLProgram {
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) throw new Error('WebGL gave no shader');
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'shader did not compile');
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  gl.useProgram(program);
  return program;
}

/** The small star-shaped sun beside the site's name. */
export function drawSuns(): void {
  const rays = Array.from({ length: 16 }, (_, i) => {
    const length = i % 2 ? 10 : i % 4 ? 13 : 16;
    return `<path d="M0-5.5V-${length}" transform="rotate(${i * 22.5})" stroke="currentColor" stroke-width="1.7"/>`;
  }).join('');
  for (const sun of all('.sun')) sun.innerHTML = `${rays}<circle r="2" fill="currentColor"/>`;
}
