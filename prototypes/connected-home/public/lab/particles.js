// Render analytical circles at native screen resolution. Each disc has a solid core
// and just one physical pixel of fractional coverage at the perimeter.
function pointLayer(canvas, curves, refresh) {
  const gl = canvas.getContext('webgl2', {
    alpha: true,
    antialias: false,
    premultipliedAlpha: true,
    depth: false,
    stencil: false,
    powerPreference: 'low-power',
  });
  if (!gl) return null;
  const data = [];
  for (let j = 0; j < curves.length; j++) {
    const { side, phase, strand, mass, points } = curves[j];
    for (const [x, y, size] of points) data.push(x, y, size, side, phase, strand, mass, (side ? 3 : 0) + (j % 3));
  }
  const packed = new Float32Array(data);
  let program,
    buffer,
    loc,
    ready = false,
    colors = '';
  function init() {
    const compile = (kind, source) => {
      const shader = gl.createShader(kind);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    };
    program = gl.createProgram();
    compile(
      gl.VERTEX_SHADER,
      `#version 300 es
   precision highp float;
   layout(location=0) in vec4 point;
   layout(location=1) in vec4 band;
   uniform vec2 viewport, drift, pointer;
   uniform vec4 poles, params;
   uniform vec3 palette[6];
   uniform float time;
   out vec4 color;
   out float diameter;
   void main(){
     float side=point.w,phase=band.x,mass=band.z,r=params.x,spread=params.y;
     float turn=cos(band.y*6.+time*.23)*.12;
     vec2 radius=r*vec2((1.+.045*sin(time*.42+phase))*(1.13-.1*spread),.93+.027*sin(time*.45+phase));
     vec2 pos=mix(poles.xy,poles.zw,side)+drift*(.2+mass)+radius*(point.xy+turn*vec2(point.y,-point.x));
     vec2 diff=pos-pointer;
     float nearBy=max(0.,1.-dot(diff,diff)/4900.);
     pos+=diff*nearBy*nearBy*.7;
     float sweep=(2.*side-1.)*point.x+.16+spread*2.+.3*point.y;
     float alpha=smoothstep(-.12,.12,sweep)*(.66+.34*mass)*params.z;
     float compact=(1.-smoothstep(85.,125.,r))*smoothstep(.65,1.,spread);
     float baseline=abs(pos.y-mix(poles.y,poles.w,side))/r;
     alpha*=mix(1.,.05+.95*smoothstep(.35,.68,baseline),compact);
     color=vec4(palette[int(band.w)],alpha);
     diameter=point.z*clamp(r/155.,.62,1.45)*params.w;
     gl_PointSize=ceil(diameter+2.);
     gl_Position=vec4((pos/viewport*2.-1.)*vec2(1.,-1.),0.,1.);
   }`,
    );
    compile(
      gl.FRAGMENT_SHADER,
      `#version 300 es
   precision highp float;
   in vec4 color;
   in float diameter;
   out vec4 pixel;
   void main(){
     float distancePx=length(gl_PointCoord-.5)*ceil(diameter+2.);
     float a=color.a*(1.-smoothstep(-.5,.5,distancePx-diameter*.5));
     pixel=vec4(color.rgb*a,a);
   }`,
    );
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, packed, gl.STATIC_DRAW);
    for (const j of [0, 1]) {
      gl.enableVertexAttribArray(j);
      gl.vertexAttribPointer(j, 4, gl.FLOAT, false, 32, 16 * j);
    }
    loc = Object.fromEntries(
      ['viewport', 'time', 'poles', 'params', 'pointer', 'drift', 'palette'].map((n) => [n, gl.getUniformLocation(program, n)]),
    );
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0);
    colors = '';
    ready = true;
    canvas.hidden = false;
  }
  function setup() {
    try {
      init();
    } catch {
      ready = false;
      canvas.hidden = true;
    }
  }
  setup();
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    ready = false;
    canvas.hidden = true;
    refresh();
  });
  canvas.addEventListener('webglcontextrestored', () => {
    setup();
    refresh();
  });
  return function paint(p, t, w, h, scale, palette, drift, pointer) {
    if (!ready || gl.isContextLost()) return false;
    const W = Math.round(w * scale),
      H = Math.round(h * scale);
    if (canvas.width !== W || canvas.height !== H) {
      canvas.width = W;
      canvas.height = H;
      gl.viewport(0, 0, W, H);
    }
    if (colors !== palette[0]) {
      gl.uniform3fv(
        loc.palette,
        palette.flatMap((s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16) / 255)),
      );
      colors = palette[0];
    }
    gl.uniform2f(loc.viewport, w, h);
    gl.uniform4f(loc.poles, p.x, p.y, p.u, p.v);
    gl.uniform2fv(loc.drift, drift);
    gl.uniform2fv(loc.pointer, pointer);
    gl.uniform4f(loc.params, p.r, p.spread, p.power, scale);
    gl.uniform1f(loc.time, t);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.POINTS, 0, packed.length / 8);
    return true;
  };
}
