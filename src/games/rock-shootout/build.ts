import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
type V3 = [number, number, number];
export interface Put {
  p?: V3;
  r?: V3;
  s?: V3 | number;
}
const Q = Math.PI / 2;
/** Collects coloured shapes into one mesh, so a whole table of clutter is a single draw call. */
export class Builder {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];
  private m = new THREE.Matrix4();
  private n3 = new THREE.Matrix3();
  private v = new THREE.Vector3();
  private c = new THREE.Color();
  private stack: THREE.Matrix4[] = [];
  /** Everything added inside `f` is placed relative to this spot. */
  at(o: Put, f: () => void) {
    const m = mat(o);
    if (this.stack.length) m.premultiply(this.stack[this.stack.length - 1]!);
    this.stack.push(m);
    f();
    this.stack.pop();
    return this;
  }
  add(g: THREE.BufferGeometry, color: number, o: Put = {}) {
    this.m.copy(mat(o));
    if (this.stack.length) this.m.premultiply(this.stack[this.stack.length - 1]!);
    this.n3.getNormalMatrix(this.m);
    this.c.set(color);
    const p = g.getAttribute('position'),
      n = g.getAttribute('normal'),
      ix = g.index,
      cnt = ix ? ix.count : p.count;
    for (let k = 0; k < cnt; k++) {
      const i = ix ? ix.getX(k) : k;
      this.v.fromBufferAttribute(p, i).applyMatrix4(this.m);
      this.pos.push(this.v.x, this.v.y, this.v.z);
      this.v.fromBufferAttribute(n, i).applyMatrix3(this.n3).normalize();
      this.nor.push(this.v.x, this.v.y, this.v.z);
      this.col.push(this.c.r, this.c.g, this.c.b);
    }
    g.dispose();
    return this;
  }
  box(w: number, h: number, d: number, color: number, o: Put = {}, r = 0.06) {
    return this.add(new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.01, h / 2.01, d / 2.01)), color, o);
  }
  cyl(r1: number, r2: number, h: number, color: number, o: Put = {}, seg = 24) {
    return this.add(new THREE.CylinderGeometry(r1, r2, h, seg), color, o);
  }
  ball(r: number, color: number, o: Put = {}) {
    const k = r < 0.31 ? 0.55 : 1;
    return this.add(new THREE.SphereGeometry(r, Math.round(22 * k), Math.round(15 * k)), color, o);
  }
  ring(r: number, t: number, color: number, o: Put = {}, arc = 6.2832) {
    return this.add(new THREE.TorusGeometry(r, t, 10, 32, arc), color, o);
  }
  lathe(pts: [number, number][], color: number, o: Put = {}, seg = 36) {
    return this.add(
      new THREE.LatheGeometry(
        pts.map(([x, y]) => new THREE.Vector2(x, y)),
        seg,
      ),
      color,
      o,
    );
  }
  tube(pts: V3[], r: number, color: number, o: Put = {}, closed = false) {
    return this.add(
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3(
          pts.map(p => new THREE.Vector3(...p)),
          closed,
        ),
        pts.length * 12,
        r,
        10,
        closed,
      ),
      color,
      o,
    );
  }
  /** Outline in x and z, standing `h` tall from the ground up. */
  slab(sh: THREE.Shape, h: number, color: number, o: Put = {}, bevel = 0.05) {
    const g = new THREE.ExtrudeGeometry(sh, {
      depth: Math.max(0.001, h - bevel * 2),
      bevelEnabled: bevel > 0,
      bevelSize: bevel,
      bevelThickness: bevel,
      bevelSegments: 2,
      curveSegments: sh.curves.length === 1 ? 56 : 7,
    });
    g.rotateX(Q);
    g.translate(0, h - bevel, 0);
    return this.add(g, color, o);
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    return g;
  }
  mesh(rough = 0.5, o: THREE.MeshStandardMaterialParameters = {}, shadow = true) {
    const m = new THREE.Mesh(
      this.geometry(),
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, ...o }),
    );
    m.castShadow = shadow;
    m.receiveShadow = true;
    return m;
  }
}
function mat(o: Put) {
  const s = o.s ?? 1,
    [sx, sy, sz] = typeof s === 'number' ? [s, s, s] : s;
  return new THREE.Matrix4().compose(
    new THREE.Vector3(...(o.p ?? [0, 0, 0])),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(...(o.r ?? [0, 0, 0]), 'YXZ')),
    new THREE.Vector3(sx, sy, sz),
  );
}
export const shape = (pts: [number, number][], smooth = false) => {
  const v = pts.map(([x, y]) => new THREE.Vector2(x, y));
  if (!smooth) return new THREE.Shape(v);
  const s = new THREE.Shape();
  s.moveTo(v[0]!.x, v[0]!.y);
  s.splineThru([...v.slice(1), v[0]!]);
  return s;
};
export function roundRect(w: number, h: number, r: number) {
  const s = new THREE.Shape(),
    x = -w / 2,
    y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}
/** Round-ish blob. `k` are radius factors around the circle. */
export const blob = (rx: number, rz: number, k: number[]) =>
  shape(
    k.map((f, i) => {
      const a = (i / k.length) * 6.2832;
      return [Math.cos(a) * rx * f, Math.sin(a) * rz * f] as [number, number];
    }),
    true,
  );
export function canvasTex(
  w: number,
  h: number,
  draw: (c: CanvasRenderingContext2D) => void,
  repeat?: [number, number],
) {
  const e = document.createElement('canvas');
  e.width = w;
  e.height = h;
  draw(e.getContext('2d')!);
  const t = new THREE.CanvasTexture(e);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(...repeat);
  }
  return t;
}
