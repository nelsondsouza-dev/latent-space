export class Vec3 {
  constructor(
    public x = 0,
    public y = 0,
    public z = 0,
  ) {}

  set(x: number, y: number, z: number): this {
    this.x = x;
    this.y = y;
    this.z = z;
    return this;
  }

  fromArray(arr: ArrayLike<number>, offset = 0): this {
    this.x = arr[offset];
    this.y = arr[offset + 1];
    this.z = arr[offset + 2];
    return this;
  }

  toArray(): [number, number, number] {
    return [this.x, this.y, this.z];
  }

  applyMatrix4(m: Mat4): this {
    const e = m.elements;
    const { x, y, z } = this;
    const w = 1 / (e[3] * x + e[7] * y + e[11] * z + e[15]);
    this.x = (e[0] * x + e[4] * y + e[8] * z + e[12]) * w;
    this.y = (e[1] * x + e[5] * y + e[9] * z + e[13]) * w;
    this.z = (e[2] * x + e[6] * y + e[10] * z + e[14]) * w;
    return this;
  }

  project(camera: Camera): this {
    return this.applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix);
  }
}

export class Mat4 {
  readonly elements = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

  copy(m: Mat4): this {
    this.elements.set(m.elements);
    return this;
  }

  equals(m: Mat4): boolean {
    const a = this.elements;
    const b = m.elements;
    for (let i = 0; i < 16; i++) {
      if (a[i] !== b[i]) return false;
    }
    return true;
  }

  multiplyMatrices(a: Mat4, b: Mat4): this {
    const ae = a.elements;
    const be = b.elements;
    const te = this.elements;

    const a11 = ae[0];
    const a21 = ae[1];
    const a31 = ae[2];
    const a41 = ae[3];
    const a12 = ae[4];
    const a22 = ae[5];
    const a32 = ae[6];
    const a42 = ae[7];
    const a13 = ae[8];
    const a23 = ae[9];
    const a33 = ae[10];
    const a43 = ae[11];
    const a14 = ae[12];
    const a24 = ae[13];
    const a34 = ae[14];
    const a44 = ae[15];

    const b11 = be[0];
    const b21 = be[1];
    const b31 = be[2];
    const b41 = be[3];
    const b12 = be[4];
    const b22 = be[5];
    const b32 = be[6];
    const b42 = be[7];
    const b13 = be[8];
    const b23 = be[9];
    const b33 = be[10];
    const b43 = be[11];
    const b14 = be[12];
    const b24 = be[13];
    const b34 = be[14];
    const b44 = be[15];

    te[0] = a11 * b11 + a12 * b21 + a13 * b31 + a14 * b41;
    te[1] = a21 * b11 + a22 * b21 + a23 * b31 + a24 * b41;
    te[2] = a31 * b11 + a32 * b21 + a33 * b31 + a34 * b41;
    te[3] = a41 * b11 + a42 * b21 + a43 * b31 + a44 * b41;

    te[4] = a11 * b12 + a12 * b22 + a13 * b32 + a14 * b42;
    te[5] = a21 * b12 + a22 * b22 + a23 * b32 + a24 * b42;
    te[6] = a31 * b12 + a32 * b22 + a33 * b32 + a34 * b42;
    te[7] = a41 * b12 + a42 * b22 + a43 * b32 + a44 * b42;

    te[8] = a11 * b13 + a12 * b23 + a13 * b33 + a14 * b43;
    te[9] = a21 * b13 + a22 * b23 + a23 * b33 + a24 * b43;
    te[10] = a31 * b13 + a32 * b23 + a33 * b33 + a34 * b43;
    te[11] = a41 * b13 + a42 * b23 + a43 * b33 + a44 * b43;

    te[12] = a11 * b14 + a12 * b24 + a13 * b34 + a14 * b44;
    te[13] = a21 * b14 + a22 * b24 + a23 * b34 + a24 * b44;
    te[14] = a31 * b14 + a32 * b24 + a33 * b34 + a34 * b44;
    te[15] = a41 * b14 + a42 * b24 + a43 * b34 + a44 * b44;

    return this;
  }

  makePerspective(left: number, right: number, top: number, bottom: number, near: number, far: number): this {
    const te = this.elements;
    const x = (2 * near) / (right - left);
    const y = (2 * near) / (top - bottom);
    const a = (right + left) / (right - left);
    const b = (top + bottom) / (top - bottom);
    const c = -(far + near) / (far - near);
    const d = (-2 * far * near) / (far - near);

    te[0] = x;
    te[1] = 0;
    te[2] = 0;
    te[3] = 0;

    te[4] = 0;
    te[5] = y;
    te[6] = 0;
    te[7] = 0;

    te[8] = a;
    te[9] = b;
    te[10] = c;
    te[11] = -1;

    te[12] = 0;
    te[13] = 0;
    te[14] = d;
    te[15] = 0;

    return this;
  }

  lookAt(eyeX: number, eyeY: number, eyeZ: number, tx: number, ty: number, tz: number, invOut?: Mat4): this {
    let zx = eyeX - tx;
    let zy = eyeY - ty;
    let zz = eyeZ - tz;
    let zLen = Math.hypot(zx, zy, zz);
    if (zLen === 0) {
      zz = 1;
    } else {
      zx /= zLen;
      zy /= zLen;
      zz /= zLen;
    }

    // up = (0, 1, 0): cross(up, z) = (z.z, 0, -z.x)
    let xx = zz;
    const xy = 0;
    let xz = -zx;
    let xLen = Math.hypot(xx, xz);
    if (xLen === 0) {
      zz += 0.0001;
      zLen = Math.hypot(zx, zy, zz);
      zx /= zLen;
      zy /= zLen;
      zz /= zLen;
      xx = zz;
      xz = -zx;
      xLen = Math.hypot(xx, xz);
    }
    xx /= xLen;
    xz /= xLen;

    // y = cross(z, x)
    const yx = zy * xz - zz * xy;
    const yy = zz * xx - zx * xz;
    const yz = zx * xy - zy * xx;

    const we = this.elements;
    we[0] = xx;
    we[1] = xy;
    we[2] = xz;
    we[3] = 0;
    we[4] = yx;
    we[5] = yy;
    we[6] = yz;
    we[7] = 0;
    we[8] = zx;
    we[9] = zy;
    we[10] = zz;
    we[11] = 0;
    we[12] = eyeX;
    we[13] = eyeY;
    we[14] = eyeZ;
    we[15] = 1;

    if (invOut) {
      const ie = invOut.elements;
      ie[0] = xx;
      ie[1] = yx;
      ie[2] = zx;
      ie[3] = 0;
      ie[4] = xy;
      ie[5] = yy;
      ie[6] = zy;
      ie[7] = 0;
      ie[8] = xz;
      ie[9] = yz;
      ie[10] = zz;
      ie[11] = 0;
      ie[12] = -(xx * eyeX + xy * eyeY + xz * eyeZ);
      ie[13] = -(yx * eyeX + yy * eyeY + yz * eyeZ);
      ie[14] = -(zx * eyeX + zy * eyeY + zz * eyeZ);
      ie[15] = 1;
    }

    return this;
  }
}

export class Camera {
  readonly position = new Vec3();
  readonly matrixWorld = new Mat4();
  readonly matrixWorldInverse = new Mat4();
  readonly projectionMatrix = new Mat4();
  private target = new Vec3();

  constructor(
    public fov: number,
    public aspect: number,
    public near: number,
    public far: number,
  ) {
    this.setViewOffset(1, 1, 0, 0, 1, 1);
  }

  setViewOffset(fullW: number, fullH: number, x: number, y: number, w: number, h: number): void {
    const top = this.near * Math.tan((this.fov * Math.PI) / 360);
    const height = 2 * top;
    const width = this.aspect * height;
    const left = -0.5 * width + (x * width) / fullW;
    const topOff = top - (y * height) / fullH;
    const wOff = (w * width) / fullW;
    const hOff = (h * height) / fullH;
    this.projectionMatrix.makePerspective(left, left + wOff, topOff, topOff - hOff, this.near, this.far);
  }

  lookAt(tx: number, ty: number, tz: number): void {
    this.target.set(tx, ty, tz);
    this.updateMatrixWorld();
  }

  updateMatrixWorld(): void {
    this.matrixWorld.lookAt(this.position.x, this.position.y, this.position.z, this.target.x, this.target.y, this.target.z, this.matrixWorldInverse);
  }
}
