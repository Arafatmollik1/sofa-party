import * as THREE from 'three';
import type { GameContext } from '../../shared/types';
import type { Figure } from '../../tv/kit/figure';
import { nameTag } from '../../tv/kit/figure';
import { clamp, damp, dampAngle, easeOut, lerp, rng } from '../../tv/kit/math';
import { addLights } from '../../tv/kit/stage';
import type { Body, Show, Sim, Snow } from './sim';
import type { Tile } from './rink';
import { Arrow, buoy, cloud, hut, iceberg, lighthouse, penguin, scarf, scarfTail, swimRing } from './shapes';
import { T } from './tune';

interface Doll {
  b: Body;
  f: Figure;
  x: number;
  z: number;
  tag: THREE.Sprite;
  arrow: Arrow;
  tail: THREE.Mesh;
  ring: THREE.Mesh;
  turn: number;
  lean: number;
  spin: number;
  side: number;
  still: number;
  swing: number;
  trail: number;
  tipX: number;
  tipZ: number;
  mood: number;
  won: number;
}
const WHITE = 0xffffff,
  SPRAY = [0xffffff, 0xd8f3fb, 0xa9e2f2],
  CHIPS = [0xffffff, 0xc9eef7, 0x8fd6ea],
  up = new THREE.Vector3(0, 1, 0);
const PITCH = 0.83;

export class View implements Show {
  private rand = rng(99);
  private t = 0;
  private dolls: Doll[];
  private seaT = { value: 0 };
  private o = new THREE.Object3D();
  private q = new THREE.Quaternion();
  private c = new THREE.Color();
  private m = new THREE.Matrix4();
  private tiles!: THREE.BatchedMesh;
  private cracks!: THREE.BatchedMesh;
  private tileId: number[] = [];
  private crackId: number[] = [];
  private halos: THREE.InstancedMesh;
  private balls: THREE.InstancedMesh;
  private crowns: THREE.InstancedMesh;
  private crown = Array.from({ length: 8 }, () => ({ x: 0, z: 0, t: 9, s: 1 }));
  private nextCrown = 0;
  private floats: { m: THREE.Object3D; y: number; p: number }[] = [];
  private crowd: THREE.InstancedMesh;
  private crowdAt: { x: number; y: number; z: number; a: number; s: number }[] = [];
  private excite = 0;
  private penguin: THREE.Mesh | null = null;
  private birdRot = 0;
  private birdSq = 0;
  private lamp: THREE.Mesh;
  private cam = { x: 0, z: 0, d: 0, pitch: 0.42, yaw: 0.5, set: false };
  private box = { x0: 0, x1: 0, z0: 0, z1: 0 };
  private winners: Body[] = [];
  private overT = 0;
  private koAt = -9;
  private koNames: string[] = [];

  constructor(
    private ctx: GameContext,
    private sim: Sim,
  ) {
    const { scene } = ctx,
      R = sim.rink.size.x;
    scene.background = new THREE.Color(0xc4e9f7);
    scene.fog = new THREE.Fog(0xc4e9f7, 34, 95);
    const size = Math.max(R, sim.rink.size.z) + 3,
      { sun, hemi } = addLights(scene, size, { sky: 0xe8f6ff, ground: 0x6cc0ee, sun: 0xffe9c4, intensity: 2.5 });
    sun.position.set(-size * 0.95, size * 0.95, size * 0.42);
    hemi.intensity = 2.0;
    this.sea();
    this.ice();
    this.lamp = this.props(R);
    const ringTex = halo();
    this.halos = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        map: ringTex,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
      ctx.players.length,
    );
    this.halos.frustumCulled = false;
    this.halos.renderOrder = 1;
    ctx.players.forEach((p, i) => this.halos.setColorAt(i, this.c.set(p.color)));
    scene.add(this.halos);
    this.balls = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(0.24, 1),
      new THREE.MeshStandardMaterial({ color: WHITE, roughness: 0.8, flatShading: true }),
      sim.snow.length,
    );
    this.balls.castShadow = true;
    this.balls.frustumCulled = false;
    scene.add(this.balls);
    this.crowns = new THREE.InstancedMesh(
      crownShape(),
      new THREE.MeshStandardMaterial({
        color: 0xf2fcff,
        emissive: 0x8fd4f0,
        emissiveIntensity: 0.4,
        roughness: 0.35,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.93,
        flatShading: true,
      }),
      this.crown.length,
    );
    this.crowns.frustumCulled = false;
    scene.add(this.crowns);
    const toy = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 });
    this.crowd = new THREE.InstancedMesh(penguin(false), toy, Math.max(1, this.crowdAt.length));
    this.crowd.frustumCulled = false;
    this.crowd.castShadow = true;
    scene.add(this.crowd);
    if (sim.bird) {
      this.penguin = new THREE.Mesh(penguin(true), toy);
      this.penguin.castShadow = this.penguin.receiveShadow = true;
      scene.add(this.penguin);
    }
    this.dolls = sim.bodies.map(b => {
      const f = ctx.figure(b.p),
        wrap = new THREE.Mesh(scarf(b.p.color), toy),
        tail = new THREE.Mesh(scarfTail(b.p.color), toy),
        ring = new THREE.Mesh(swimRing(b.p.color), toy),
        tag = nameTag(b.p.name, '#fff', 0.5),
        arrow = new Arrow(b.p.color);
      ring.castShadow = true;
      tail.position.set(0.3, 0.45, 0.47);
      ring.visible = false;
      f.body.add(wrap, tail);
      scene.add(ring, tag, arrow.mesh);
      return {
        b,
        f,
        x: b.x,
        z: b.z,
        tag,
        arrow,
        tail,
        ring,
        turn: 0,
        lean: 0,
        spin: 0,
        side: 0,
        still: 1,
        swing: 0,
        trail: 0,
        tipX: 1,
        tipZ: 0,
        mood: 0,
        won: 0,
      };
    });
  }

  /* ---- building ---- */
  private sea() {
    const g = new THREE.PlaneGeometry(190, 190, 124, 124).rotateX(-Math.PI / 2),
      p = g.getAttribute('position'),
      s = 190 / 124;
    for (let i = 0; i < p.count; i++)
      p.setXYZ(i, p.getX(i) + (this.rand() - 0.5) * s * 0.7, 0, p.getZ(i) + (this.rand() - 0.5) * s * 0.7);
    const mat = new THREE.MeshStandardMaterial({ color: 0x0c6fc6, roughness: 0.5, flatShading: true });
    mat.onBeforeCompile = sh => {
      sh.uniforms.uT = this.seaT;
      sh.vertexShader =
        'uniform float uT; flat varying float vH;\n' +
        sh.vertexShader.replace(
          '#include <begin_vertex>',
          `vec3 transformed = position; { vec2 q = position.xz; float far = smoothstep(6., 22., length(q)); vH = sin(q.x*.55+uT*.9)*.42 + sin(q.y*.7-uT*.75+q.x*.2)*.36 + sin((q.x+q.y)*1.15+uT*1.35)*.22; transformed.y += vH * mix(.13, .46, far); }`,
        );
      sh.fragmentShader =
        'flat varying float vH;\n' +
        sh.fragmentShader.replace(
          '#include <color_fragment>',
          '#include <color_fragment>\n diffuseColor.rgb = mix(diffuseColor.rgb*.8, vec3(.035,.33,.74), smoothstep(-.7,.8,vH)) + vec3(.05,.12,.12)*smoothstep(.62,.95,vH);',
        );
    };
    const sea = new THREE.Mesh(g, mat);
    sea.position.y = T.sea;
    sea.receiveShadow = true;
    this.ctx.scene.add(sea);
  }
  private ice() {
    const { rink } = this.sim,
      ext = Math.max(rink.size.x, rink.size.z) + 0.3,
      n = rink.tiles.length,
      map = paint(this.sim, ext, this.rand);
    this.tiles = new THREE.BatchedMesh(
      n,
      n * 230,
      1,
      new THREE.MeshStandardMaterial({ vertexColors: true, map, roughness: 0.34 }),
    );
    this.cracks = new THREE.BatchedMesh(
      n,
      n * 260,
      1,
      new THREE.MeshBasicMaterial({
        color: 0x0f5796,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    );
    for (const b of [this.tiles, this.cracks]) {
      b.perObjectFrustumCulled = false;
      b.sortObjects = false;
      b.frustumCulled = false;
      this.ctx.scene.add(b);
    }
    this.tiles.castShadow = this.tiles.receiveShadow = true;
    for (const t of rink.tiles) {
      const g = tileShape(t, ext, this.rand),
        k = crackShape(t, this.rand);
      this.tileId.push(this.tiles.addInstance(this.tiles.addGeometry(g)));
      this.crackId.push(this.cracks.addInstance(this.cracks.addGeometry(k)));
      g.dispose();
      k.dispose();
      this.m.makeTranslation(t.x, 0, t.z);
      this.tiles.setMatrixAt(t.i, this.m);
      this.tiles.setColorAt(t.i, this.c.set(WHITE));
      this.cracks.setMatrixAt(t.i, this.m);
      this.cracks.setVisibleAt(t.i, false);
    }
  }
  private props(R: number) {
    const { scene } = this.ctx,
      mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }),
      Z = this.sim.rink.size.z,
      put = (g: THREE.BufferGeometry, x: number, z: number, rot = 0, s = 1, bob = 0) => {
        const m = new THREE.Mesh(g, mat);
        m.position.set(x, T.sea + 0.3, z);
        m.rotation.y = rot;
        m.scale.setScalar(s);
        m.castShadow = !bob || bob === 9 || bob === 11;
        m.receiveShadow = true;
        scene.add(m);
        if (bob) this.floats.push({ m, y: T.sea + 0.1, p: bob });
        return m;
      };
    put(lighthouse(), -R - 4.6, -Z - 5.4, 0.25, 0.95);
    put(hut(), R + 4.4, -Z - 4.4, -0.35, 0.95);
    const bergs: [number, number, number, number][] = [
      [-R - 6.5, 1.2, 1.25, 1.7],
      [R + 7.2, 2.4, 1.4, 2.1],
      [2.2, -Z - 8.5, 1.9, 2.6],
      [-6, -Z - 13, 2.4, 3.6],
      [R + 13, -12, 2.6, 4],
      [-R - 15, -11, 3, 4.6],
      [13, -30, 4, 6],
    ];
    bergs.forEach(([x, z, w, h], i) => {
      put(iceberg(this.rand, w, h), x, z, i * 1.3, 1, i + 1);
      if (i < 3)
        for (let k = 0; k < (i === 2 ? 3 : 2); k++) {
          const a = i === 2 ? (k - 1) * 0.9 + 1.57 : (i ? 2.4 : 0.6) + k * 0.8;
          this.crowdAt.push({
            x: x + w * 0.2 + Math.cos(a) * w * 1.12,
            y: 0.02,
            z: z + Math.sin(a) * w * 1.02,
            a: Math.atan2(-x, -z) + (k - 0.5) * 0.3,
            s: 0.5 + this.rand() * 0.12,
          });
        }
    });
    put(buoy(), -R - 2.1, Z + 0.9, 0, 0.9, 9);
    put(buoy(), R + 2.3, -Z + 0.6, 0, 0.9, 11);
    const cg = new THREE.MeshStandardMaterial({
      color: WHITE,
      roughness: 1,
      emissive: 0x9fc7dd,
      emissiveIntensity: 0.5,
      fog: false,
    });
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(cloud(this.rand), cg);
      m.position.set(-34 + i * 23 + this.rand() * 6, 9 + this.rand() * 5, -58 - this.rand() * 10);
      m.scale.setScalar(2 + this.rand());
      scene.add(m);
    }
    const beam = new THREE.Mesh(
      new THREE.SphereGeometry(0.34, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0xfff3b8, toneMapped: false }),
    );
    beam.position.set(-R - 4.6, T.sea + 0.3 + 5.85 * 0.95, -Z - 5.4);
    scene.add(beam);
    return beam;
  }

  /* ---- moments ---- */
  private doll(b: Body) {
    return this.dolls[b.i]!;
  }
  dash(b: Body, pow: number) {
    const d = this.doll(b);
    d.f.squash(-0.25 - pow * 0.4);
    d.lean = 0.25 + pow * 0.35;
    d.spin = 0;
    d.f.setMood('focus', 0.5);
    this.ctx.fx.burst(
      { x: b.x - b.hx * 0.35, y: 0.08, z: b.z - b.hz * 0.35 },
      {
        count: 5 + Math.round(pow * 11),
        speed: 1.6 + pow * 2,
        up: 1.4 + pow * 1.2,
        size: 0.1,
        life: 0.5,
        colors: SPRAY,
        floor: 0.03,
      },
    );
  }
  hit(a: Body, b: Body, force: number, x: number, z: number) {
    const { fx } = this.ctx,
      big = clamp(force / 12, 0.1, 1.2),
      v = this.doll(b);
    v.f.squash(0.2 + big * 0.5);
    this.doll(a).f.squash(0.12 + big * 0.25);
    if (force > 3) {
      v.f.setMood('ouch', 0.4 + big * 0.35);
      v.spin = force > 7 ? (this.rand() < 0.5 ? -1 : 1) * Math.PI * 2 : v.spin;
      v.lean = -0.35 * big;
    }
    fx.burst(
      { x, y: 0.65, z },
      {
        count: Math.round(5 + big * 15),
        speed: 2 + big * 4,
        up: 2 + big * 2,
        size: 0.09 + big * 0.06,
        life: 0.5,
        colors: force > 6 ? [0xffffff, 0xffe27a, 0xd8f3fb] : SPRAY,
      },
    );
    if (force > 4) fx.ring({ x, y: 0.02, z }, WHITE, 0.7 + big * 1.3, 0.35);
    if (force > 7.5) {
      fx.shake(clamp((force - 6) * 0.05, 0.08, 0.42));
      this.excite = Math.max(this.excite, 0.5);
    }
  }
  fall(b: Body) {
    const d = this.doll(b),
      { ctx } = this,
      v = Math.hypot(b.vx, b.vz) || 1;
    d.tipX = b.vx / v;
    d.tipZ = b.vz / v;
    d.f.setMood('ouch');
    d.f.arms(true);
    d.f.squash(-0.3);
    d.lean = 0;
    this.excite = 1.4;
    ctx.sfx('crowd_ooh', { volume: 0.5 });
    if (this.sim.living >= 1 && this.sim.living <= 2) ctx.say('v_and_out');
    if (ctx.time - this.koAt > 1.1) this.koNames = [];
    this.koAt = ctx.time;
    this.koNames.push(b.p.name);
    const n = this.koNames;
    ctx.hud.banner(
      n.length === 1
        ? `${n[0]} is out`
        : n.length === 2
          ? `${n[0]} and ${n[1]} are out`
          : `${n.length} players are out`,
      1300,
      n.length === 1 ? b.p.seat : undefined,
    );
  }
  splash(b: Body) {
    const at = { x: b.x, y: T.sea, z: b.z },
      { fx } = this.ctx;
    this.plume(b.x, b.z, 1);
    fx.burst(at, { count: 34, speed: 2.6, up: 8.5, size: 0.17, life: 0.95, gravity: 15, spread: 0.35, colors: SPRAY });
    fx.burst(at, { count: 16, speed: 5, up: 3.6, size: 0.12, life: 0.7, gravity: 11, spread: 0.5, colors: SPRAY });
    for (let i = 0; i < 3; i++) fx.ring({ x: b.x, y: T.sea + 0.12, z: b.z }, 0xe9fbff, 1.4 + i * 0.9, 0.7 + i * 0.4);
    fx.shake(0.12);
    this.doll(b).mood = 1.7;
  }
  private plume(x: number, z: number, s: number) {
    Object.assign(this.crown[this.nextCrown]!, { x, z, t: 0, s });
    this.nextCrown = (this.nextCrown + 1) % this.crown.length;
  }
  crack(t: Tile) {
    this.ctx.sfx('ice_crack', { volume: 0.55, rate: 0.9 + this.rand() * 0.3 });
    this.ctx.fx.burst(
      { x: t.x, y: 0.05, z: t.z },
      { count: 7, speed: 1.6, up: 2.4, size: 0.09, life: 0.6, colors: CHIPS, floor: 0.02, spread: 0.4 },
    );
  }
  sink(t: Tile) {
    this.ctx.sfx('splash', { volume: 0.32, rate: 0.72 });
    const at = { x: t.x, y: T.sea, z: t.z };
    this.ctx.fx.burst(at, { count: 13, speed: 2.2, up: 3.6, size: 0.13, life: 0.7, spread: 0.85, colors: SPRAY });
    this.ctx.fx.ring({ ...at, y: T.sea + 0.12 }, 0xe9fbff, 1.9, 0.9);
  }
  thrown(b: Body) {
    const d = this.doll(b);
    d.f.squash(-0.3);
    d.lean = 0.5;
  }
  snowHit(s: Snow, b: Body) {
    this.ctx.fx.burst(s, { count: 20, speed: 2.8, up: 2.6, size: 0.12, life: 0.55, colors: [0xffffff, 0xe8f8fd] });
    const d = this.doll(b);
    d.f.squash(0.3);
    d.f.setMood('ouch', 0.4);
  }
  snowLand(s: Snow, ice: boolean) {
    this.ctx.fx.burst(
      { x: s.x, y: ice ? 0.05 : T.sea, z: s.z },
      { count: 9, speed: 1.5, up: ice ? 1.6 : 3, size: 0.09, life: 0.45, colors: SPRAY },
    );
  }
  birdDive() {
    const g = this.sim.bird!;
    this.plume(g.x, g.z, 1.3);
    this.ctx.fx.burst(
      { x: g.x, y: T.sea, z: g.z },
      { count: 36, speed: 3.4, up: 8, size: 0.17, life: 0.9, gravity: 14, colors: SPRAY },
    );
    this.ctx.fx.ring({ x: g.x, y: T.sea + 0.12, z: g.z }, 0xe9fbff, 2.6, 1);
  }
  bird(b: Body, x: number, z: number) {
    this.birdSq = 1;
    this.hit(b, b, 9, x, z);
  }
  over(w: Body[]) {
    this.winners = w;
    const { ctx } = this,
      won = w[0]!;
    if (this.sim.living === 1) {
      ctx.hud.banner(`${won.p.name} wins the round`, 2300, won.p.seat);
      ctx.sfx('crowd_cheer', { volume: 0.75 });
      const d = this.doll(won);
      d.f.setMood('cheer');
      d.f.arms(true);
      ctx.fx.confetti({ x: won.x, y: 1.6, z: won.z }, 90);
      ctx.tell(won.p.id, { mood: 'win', note: 'You win!', buzz: 160 });
    } else {
      ctx.hud.banner(w.length > 1 ? "It's a tie" : `${won.p.name} was last out`, 2300);
      ctx.say('v_draw');
    }
    this.excite = 3;
    for (const b of this.sim.bodies) if (b.mode === 'swim' && w[0] !== b) ctx.tell(b.p.id, { note: '' });
  }

  /* ---- every frame ---- */
  frame(dt: number) {
    const { ctx, sim } = this,
      live = ctx.phase === 'play' || ctx.phase === 'over';
    this.t += dt;
    this.seaT.value = this.t;
    this.excite = Math.max(0, this.excite - dt);
    if (sim.done) this.overT += dt;
    this.drawIce();
    for (const d of this.dolls) this.drawDoll(d, dt, live);
    this.halos.instanceMatrix.needsUpdate = true;
    const o = this.o;
    o.rotation.set(0, 0, 0);
    sim.snow.forEach((s, i) => {
      o.position.set(s.x, s.y, s.z);
      o.rotation.set(s.t * 9, s.t * 5, 0);
      o.scale.setScalar(s.on ? 1 : 0);
      o.updateMatrix();
      this.balls.setMatrixAt(i, o.matrix);
    });
    this.balls.instanceMatrix.needsUpdate = true;
    this.crown.forEach((k, i) => {
      k.t += dt;
      const u = k.t / 0.62;
      o.position.set(k.x, T.sea - 0.05, k.z);
      o.rotation.set(0, i * 1.7, 0);
      if (u >= 1) o.scale.setScalar(0);
      else
        o.scale.set(
          (0.55 + easeOut(u) * 0.75) * k.s,
          Math.sin(Math.min(1, u * 1.08) * Math.PI) * 2.1 * k.s + 0.01,
          (0.55 + easeOut(u) * 0.75) * k.s,
        );
      o.updateMatrix();
      this.crowns.setMatrixAt(i, o.matrix);
    });
    this.crowns.instanceMatrix.needsUpdate = true;
    for (const f of this.floats) {
      f.m.position.y = f.y + Math.sin(this.t * 0.8 + f.p) * 0.1;
      f.m.rotation.z = Math.sin(this.t * 0.6 + f.p * 2) * 0.025;
      f.m.rotation.x = Math.cos(this.t * 0.5 + f.p) * 0.02;
    }
    this.crowdAt.forEach((k, i) => {
      const j = Math.min(1, this.excite),
        h = Math.abs(Math.sin(this.t * 7 + i * 1.3)) * 0.4 * j;
      o.position.set(k.x, T.sea + 0.42 + k.y + h + Math.sin(this.t * 0.8 + (i >> 1)) * 0.05, k.z);
      o.rotation.set(
        0,
        k.a + Math.sin(this.t * 0.9 + i * 2) * 0.25,
        Math.sin(this.t * (2 + j * 9) + i) * (0.05 + j * 0.1),
      );
      o.scale.setScalar(k.s * 1.25);
      o.updateMatrix();
      this.crowd.setMatrixAt(i, o.matrix);
    });
    this.crowd.instanceMatrix.needsUpdate = true;
    if (this.penguin && sim.bird) {
      const g = sim.bird,
        m = this.penguin,
        v = Math.hypot(g.vx, g.vz);
      this.birdSq = Math.max(0, this.birdSq - dt * 2.4);
      const k = Math.sin(this.birdSq * 14) * this.birdSq * 0.28;
      m.visible = g.on;
      m.position.set(g.x, g.y, g.z);
      if (v > 0.3) this.birdRot = dampAngle(this.birdRot, Math.atan2(g.vx, g.vz), 2.5, dt);
      m.rotation.set(g.y !== 0 ? 0.7 : 0, this.birdRot, Math.sin(this.t * 5) * 0.09 * Math.min(1, v));
      m.scale.set(1.12 * (1 + k), 1.12 * (1 - k), 1.12 * (1 + k));
    }
    this.lamp.scale.setScalar(1 + Math.max(0, Math.sin(this.t * 1.6)) * 0.3);
    this.camera(dt);
  }
  private drawIce() {
    const { m, q, c } = this;
    for (const t of this.sim.rink.tiles) {
      const bob = Math.sin(this.t * 1.1 + t.x * 0.5 + t.z * 0.35) * 0.012;
      if (t.state === 0) {
        m.makeTranslation(t.x, bob, t.z);
        this.tiles.setMatrixAt(t.i, m);
        this.tiles.setColorAt(t.i, c.setRGB(1, 1, 1));
        this.cracks.setVisibleAt(t.i, false);
        continue;
      }
      if (t.state === 1) {
        const u = t.t / T.warn,
          a = 0.018 + u * 0.03,
          x = t.x + Math.sin(t.t * 61 + t.i) * a,
          z = t.z + Math.cos(t.t * 53 + t.i * 2) * a,
          tilt = u * u * 0.05;
        q.setFromAxisAngle(up.set(t.tiltX, 0, t.tiltZ), tilt + Math.sin(t.t * 40) * 0.012);
        m.compose(this.o.position.set(x, -0.05 * u, z), q, this.o.scale.set(1, 1, 1));
        this.tiles.setMatrixAt(t.i, m);
        const grow =
          u < 0.33
            ? 0.5 * easeOut(u / 0.16 > 1 ? 1 : u / 0.16)
            : u < 0.66
              ? 0.5 + 0.28 * easeOut(clamp((u - 0.33) / 0.1, 0, 1))
              : 0.78 + 0.22 * easeOut(clamp((u - 0.66) / 0.1, 0, 1));
        m.compose(this.o.position.set(x, -0.05 * u + 0.012, z), q, this.o.scale.set(grow, 1, grow));
        this.cracks.setMatrixAt(t.i, m);
        this.cracks.setVisibleAt(t.i, true);
        const p = 0.5 + 0.5 * Math.sin(t.t * (9 + u * 12));
        this.tiles.setColorAt(t.i, c.setRGB(lerp(0.66, 0.34, u) + p * 0.12, lerp(0.86, 0.68, u) + p * 0.07, 1));
        continue;
      }
      const gone = t.state === 3,
        u = t.t / T.sink;
      this.tiles.setVisibleAt(t.i, !gone);
      this.cracks.setVisibleAt(t.i, !gone && u < 0.6);
      if (gone) continue;
      q.setFromAxisAngle(up.set(t.tiltX, 0, t.tiltZ), 0.05 + easeOut(u) * 0.85);
      m.compose(
        this.o.position.set(t.x, -0.05 - u * u * 3.4 + Math.sin(u * 9) * 0.05, t.z),
        q,
        this.o.scale.set(1, 1, 1),
      );
      this.tiles.setMatrixAt(t.i, m);
      m.compose(this.o.position.set(t.x, -0.038 - u * u * 3.4 + Math.sin(u * 9) * 0.05, t.z), q, this.o.scale);
      this.cracks.setMatrixAt(t.i, m);
      this.tiles.setColorAt(t.i, c.setRGB(lerp(0.36, 0.12, u), lerp(0.7, 0.42, u), lerp(1, 0.8, u)));
    }
    up.set(0, 1, 0);
  }
  private drawDoll(d: Doll, dt: number, live: boolean) {
    const { b, f } = d,
      g = f.group,
      body = f.body,
      v = Math.hypot(b.vx, b.vz);
    d.x += b.vx * dt;
    d.z += b.vz * dt;
    if (Math.hypot(b.x - d.x, b.z - d.z) > 1.4) {
      d.x = b.x;
      d.z = b.z;
    }
    d.x = damp(d.x, b.x, 22, dt);
    d.z = damp(d.z, b.z, 22, dt);
    d.still = b.aiming || v > 1.2 ? 0 : d.still + dt;
    const cheer = this.winners.includes(b) && b.mode === 'ice';
    let face = d.still > 0.9 || cheer || !live ? clamp(b.hx, -1, 1) * 0.45 : Math.atan2(b.hx, b.hz);
    if (b.mode === 'fall') face = Math.atan2(b.hx, b.hz);
    d.turn = dampAngle(d.turn, face, b.aiming ? 20 : 9, dt);
    d.lean = damp(d.lean, b.aiming ? -0.1 - b.pow * 0.24 : 0, b.aiming ? 14 : 4.5, dt);
    d.spin = Math.abs(d.spin) < 0.02 ? 0 : damp(d.spin, 0, 4.2, dt);
    d.swing = damp(d.swing, clamp(v * 0.13, 0, 1.25), 7, dt);
    d.tail.rotation.set(
      -0.12 - d.swing * 0.35 + Math.sin(this.t * 9 + b.i) * 0.09 * d.swing,
      0,
      0.18 + d.swing * 0.75 + Math.sin(this.t * 11 + b.i) * 0.14 * d.swing,
    );
    let y = 0,
      tag = 2.32;
    g.rotation.y = d.turn + d.spin;
    body.rotation.set(d.lean, 0, 0);
    f.walk(b.mode === 'ice' && v > 0.6 && v < 4 ? v * 0.22 : 0);
    if (b.mode === 'ice') {
      if (b.air > 0) {
        const u = 1 - b.air / b.airMax;
        y = 4 * u * (1 - u) * (0.12 + b.airMax * 1.3);
      }
      if (cheer) {
        d.won += dt;
        y = Math.abs(Math.sin(d.won * 6.2)) * 0.62;
      }
      const t = this.sim.rink.at(b.x, b.z);
      if (t?.state === 1) {
        y -= 0.05 * (t.t / T.warn);
        body.rotation.z = Math.sin(t.t * 26) * 0.05;
      }
      if (v > 5.5 && b.air <= 0 && dt > 0 && (d.trail += dt) > 0.035) {
        d.trail = 0;
        this.ctx.fx.burst(
          { x: b.x, y: 0.05, z: b.z },
          { count: 2, speed: 0.9, up: 1, size: 0.075, life: 0.4, colors: SPRAY, floor: 0.02 },
        );
      }
      f.arms(b.teeter > 0 || cheer);
      if (b.teeter > 0) body.rotation.set(0.2 + Math.sin(b.teeter * 24) * 0.16, 0, Math.cos(b.teeter * 19) * 0.12);
      d.ring.visible = false;
    } else if (b.mode === 'fall') {
      y = b.y;
      const a = Math.min(1.75, b.modeT * 3.1),
        c = Math.cos(d.turn),
        s = Math.sin(d.turn),
        lx = d.tipX * c - d.tipZ * s,
        lz = d.tipX * s + d.tipZ * c;
      body.rotation.set(lz * a, 0, -lx * a);
      f.walk(1.4);
      tag = 2.2;
    } else {
      const u = b.modeT,
        rise = easeOut(clamp((u - 0.45) / 0.45, 0, 1)),
        bob = Math.sin(this.t * 2.3 + b.i * 1.9) * 0.06;
      y = T.sea - 2.4 + rise * 2.1 + bob;
      body.rotation.set(d.lean * 0.6 + Math.sin(this.t * 1.7 + b.i) * 0.06, 0, Math.sin(this.t * 1.4 + b.i * 2) * 0.09);
      d.ring.visible = u > 0.4;
      d.ring.position.set(d.x, y + 0.36, d.z);
      d.ring.rotation.set(Math.sin(this.t * 1.7 + b.i) * 0.07, d.turn, Math.sin(this.t * 1.4 + b.i * 2) * 0.09);
      f.arms(u < 1.5 || b.aiming);
      if (d.mood > 0 && (d.mood -= dt) <= 0) f.setMood('happy');
      tag = 2.05;
      if (u < 0.45) tag = 2.6;
    }
    g.position.set(d.x, y, d.z);
    d.tag.position.set(d.x, Math.max(y, T.sea - 0.4) + tag, d.z);
    const out = b.mode === 'swim';
    d.tag.material.opacity = damp(d.tag.material.opacity, out && !b.aiming ? 0.72 : 1, 6, dt);
    const o = this.o,
      on = b.mode === 'ice',
      ready = b.cool <= 0 ? 1 : 1 - clamp(b.cool / b.coolMax, 0, 1);
    o.position.set(d.x, 0.025, d.z);
    o.rotation.set(0, 0, 0);
    o.scale.setScalar(on ? (b.cool > 0 ? 1.25 + ready * 0.45 : 1.75 + Math.sin(this.t * 3 + b.i) * 0.04) : 0);
    o.updateMatrix();
    this.halos.setMatrixAt(b.i, o.matrix);
    const A = d.arrow;
    A.mesh.visible = b.aiming && !this.sim.done;
    if (A.mesh.visible) {
      A.set(0.35 + b.pow * 2.7 + (b.pow > 0.97 ? Math.sin(this.t * 16) * 0.09 : 0));
      A.mesh.position.set(d.x, out ? 0.12 : 0.01, d.z);
      A.mesh.rotation.y = Math.atan2(b.ax, b.az);
    }
  }
  private camera(dt: number) {
    const { ctx, sim, cam, box } = this,
      { rink } = sim,
      live = ctx.phase === 'play' || ctx.phase === 'over',
      alive = sim.living;
    let x0 = 1e9,
      x1 = -1e9,
      z0 = 1e9,
      z1 = -1e9,
      ix0 = 1e9,
      ix1 = -1e9,
      iz0 = 1e9,
      iz1 = -1e9;
    for (const t of rink.tiles)
      if (t.state < 2) {
        ix0 = Math.min(ix0, t.x - 0.9);
        ix1 = Math.max(ix1, t.x + 0.9);
        iz0 = Math.min(iz0, t.z - 0.9);
        iz1 = Math.max(iz1, t.z + 0.9);
      }
    if (ix0 > ix1) {
      ix0 = rink.focus.x - 2;
      ix1 = rink.focus.x + 2;
      iz0 = rink.focus.z - 2;
      iz1 = rink.focus.z + 2;
    }
    const pad = sim.done ? 2.2 : alive <= 2 ? 2.4 : 2;
    for (const b of sim.bodies)
      if (
        b.mode === 'ice' ||
        b.mode === 'fall' ||
        (b.mode === 'swim' && b.modeT < 0.9) ||
        (b.mode === 'swim' && (!b.p.bot || alive > 2) && !sim.done)
      ) {
        const m = b.mode === 'ice' ? pad : 0.8;
        x0 = Math.min(x0, b.x - m);
        x1 = Math.max(x1, b.x + m);
        z0 = Math.min(z0, b.z - m);
        z1 = Math.max(z1, b.z + m);
      }
    const w = !live ? 1 : sim.done ? 0.12 : alive <= 2 ? (sim.bodies.length > 2 ? 0.35 : 0.65) : 0.8;
    if (x0 > x1) {
      x0 = ix0;
      x1 = ix1;
      z0 = iz0;
      z1 = iz1;
    }
    x0 = Math.min(x0, lerp(x0, ix0 - 0.5, w));
    x1 = Math.max(x1, lerp(x1, ix1 + 0.5, w));
    z0 = Math.min(z0, lerp(z0, iz0 - 0.5, w));
    z1 = Math.max(z1, lerp(z1, iz1 + 0.5, w));
    const k = (cur: number, to: number, out: boolean) => (box.x1 === box.x0 ? to : damp(cur, to, out ? 3.4 : 1.1, dt));
    box.x0 = k(box.x0, x0, x0 < box.x0);
    box.x1 = box.x1 === box.x0 ? x1 : k(box.x1, x1, x1 > box.x1);
    box.z0 = k(box.z0, z0, z0 < box.z0);
    box.z1 = k(box.z1, z1, z1 > box.z1);
    const tanV = Math.tan((ctx.camera.fov * Math.PI) / 360),
      tanH = tanV * ctx.camera.aspect,
      sp = Math.sin(PITCH),
      cp = Math.cos(PITCH),
      cx = (box.x0 + box.x1) / 2,
      hw = (box.x1 - box.x0) / 2;
    let cz = (box.z0 + box.z1) / 2,
      D = 0;
    for (let i = 0; i < 10; i++) {
      const n = box.z1 - cz,
        f = box.z0 - cz,
        top = (1.7 * cp - f * sp) / (tanV * 0.76) + 1.7 * sp + f * cp,
        bot = (n * sp) / (tanV * 0.88) + n * cp,
        side = hw / (tanH * 0.93) + n * cp * 0.6;
      D = Math.max(top, bot, side, 10.5);
      cz += (bot - top) * 0.12;
    }
    const intro = ctx.phase === 'intro',
      P = intro ? 0.4 : PITCH,
      Y = intro ? Math.sin(this.t * 0.22 + 0.4) * 0.5 : 0,
      far = intro ? D * 1.02 : D;
    if (!cam.set) {
      cam.set = true;
      cam.x = cx;
      cam.z = cz;
      cam.d = far * (intro ? 1 : 1.25);
      cam.pitch = intro ? P : 0.5;
      cam.yaw = intro ? Y : 0.35;
    }
    const r = live ? 5 : 2.6;
    cam.x = damp(cam.x, cx, r, dt);
    cam.z = damp(cam.z, cz, r, dt);
    cam.d = damp(cam.d, far, r, dt);
    cam.pitch = damp(cam.pitch, P, 2.6, dt);
    cam.yaw = damp(cam.yaw, Y, 2.6, dt);
    const c = ctx.camera,
      sway = live ? 0 : Math.sin(this.t * 0.5) * 0.15;
    c.position.set(
      cam.x + Math.sin(cam.yaw) * Math.cos(cam.pitch) * cam.d + sway,
      Math.sin(cam.pitch) * cam.d,
      cam.z + Math.cos(cam.yaw) * Math.cos(cam.pitch) * cam.d,
    );
    c.lookAt(cam.x, 0, cam.z);
  }
  dispose() {
    this.tiles.dispose();
    this.cracks.dispose();
  }
}

/* ---- textures and tile shapes ---- */
function halo() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d')!;
  x.strokeStyle = '#fff';
  for (const [w, a] of [
    [26, 0.25],
    [18, 0.4],
    [10, 1],
  ] as const) {
    x.lineWidth = w;
    x.globalAlpha = a;
    x.beginPath();
    x.arc(64, 64, 46, 0, 7);
    x.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
/** One picture over the whole rink, so skate marks and painted lines run across the tiles. */
function paint(sim: Sim, ext: number, rand: () => number) {
  const S = 2048,
    c = document.createElement('canvas');
  c.width = c.height = S;
  const x = c.getContext('2d')!,
    k = S / (ext * 2),
    { rink, kind } = sim;
  x.fillStyle = '#dcf3ff';
  x.fillRect(0, 0, S, S);
  for (let i = 0; i < 46; i++) {
    x.fillStyle = i % 2 ? 'rgba(255,255,255,.5)' : 'rgba(160,222,244,.3)';
    const px = rand() * S,
      py = rand() * S;
    x.beginPath();
    for (let a = 0; a < 6.28; a += 0.7) {
      const r = (50 + rand() * 90) * (S / 2048);
      x.lineTo(px + Math.cos(a) * r * 1.5, py + Math.sin(a) * r);
    }
    x.fill();
  }
  x.translate(S / 2, S / 2);
  x.scale(k, k);
  const mark = (cx: number, cy: number, r: number, w: number, col: string) => {
      x.strokeStyle = col;
      x.lineWidth = w;
      x.beginPath();
      x.arc(cx, cy, r, 0, 7);
      x.stroke();
    },
    dot = (cx: number, cy: number, r: number, col: string) => {
      x.fillStyle = col;
      x.beginPath();
      x.arc(cx, cy, r, 0, 7);
      x.fill();
    };
  const red = '#ef8f86',
    blue = '#86b7ea',
    R = rink.radius;
  if (kind === 4)
    for (const s of [-1, 1]) {
      const col = s < 0 ? red : blue;
      mark(s * rink.islandX, 0, 1.7, 0.17, col);
      dot(s * rink.islandX, 0, 0.3, col);
      if (s > 0) {
        x.save();
        x.beginPath();
        x.rect(-T.gap / 2 - 0.02, -1.02, T.gap + 0.04, 2.04);
        x.clip();
        x.fillStyle = '#ffd166';
        for (let i = -6; i < 7; i++) {
          x.beginPath();
          x.moveTo(i * 0.8, -1.1);
          x.lineTo(i * 0.8 + 0.4, -1.1);
          x.lineTo(i * 0.8 + 1.5, 1.1);
          x.lineTo(i * 0.8 + 1.1, 1.1);
          x.fill();
        }
        x.restore();
      }
    }
  else if (kind === 5) {
    mark(0, 0, R * 0.62, 0.42, red);
    mark(0, 0, R * 0.3, 0.42, red);
    dot(0, 0, 0.36, red);
  } else {
    x.fillStyle = blue;
    for (const s of [-1, 1]) x.fillRect(s * R * 0.56 - 0.13, -R - 1, 0.26, R * 2 + 2);
    if (kind === 2) mark(0, 0, T.hole + 1.35, 0.17, red);
    else {
      x.fillStyle = red;
      x.fillRect(-0.09, -R - 1, 0.18, R * 2 + 2);
      dot(0, 0, 1.75, '#dcf3ff');
      mark(0, 0, 1.75, 0.17, red);
      dot(0, 0, 0.3, red);
    }
  }
  x.lineCap = 'round';
  for (let i = 0; i < 230; i++) {
    const a = rand() * 6.28,
      r = 0.8 + rand() * 3,
      px = (rand() * 2 - 1) * ext,
      py = (rand() * 2 - 1) * ext;
    x.strokeStyle = i % 3 ? 'rgba(255,255,255,.85)' : 'rgba(126,196,220,.5)';
    x.lineWidth = 0.018 + rand() * 0.028;
    x.beginPath();
    x.arc(px, py, r, a, a + 0.25 + rand() * 0.7);
    x.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.flipY = false;
  return t;
}
function tileShape(t: Tile, ext: number, rand: () => number) {
  const n = t.poly.length / 2,
    pos: number[] = [],
    col: number[] = [],
    uv: number[] = [],
    C = new THREE.Color(),
    P = (i: number) => [t.poly[((i + n) % n) * 2]! - t.x, t.poly[((i + n) % n) * 2 + 1]! - t.z] as const,
    area = Array.from({ length: n }, (_, i) => {
      const a = P(i),
        b = P(i + 1);
      return a[0] * b[1] - b[0] * a[1];
    }).reduce((a, b) => a + b, 0),
    dir = area > 0 ? 1 : -1;
  const ring = (inset: number, y: number) =>
      Array.from({ length: n }, (_, i) => {
        const [x, z] = P(i * dir),
          l = Math.hypot(x, z),
          k = (l - inset) / l;
        return [x * k, y, z * k] as [number, number, number];
      }),
    depth = 0.95 + rand() * 0.3;
  const tri = (a: number[], b: number[], c: number[], color: number, top = false) => {
    for (const v of [a, b, c]) {
      pos.push(v[0]!, v[1]!, v[2]!);
      C.set(color).toArray(col, col.length);
      if (top) uv.push((v[0]! + t.x) / (ext * 2) + 0.5, (v[2]! + t.z) / (ext * 2) + 0.5);
      else uv.push(-1, -1);
    }
  };
  const quad = (A: number[][], B: number[][], color: number) => {
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      tri(A[i]!, A[j]!, B[j]!, color);
      tri(A[i]!, B[j]!, B[i]!, color);
    }
  };
  const top = ring(0.13, 0),
    edge = ring(0.03, -0.085),
    mid = ring(0.05, -0.36),
    low = ring(0.12, -0.62),
    base = ring(0.4, -depth),
    foam0 = ring(0.1, -0.475),
    foam1 = ring(-0.17, -0.5),
    shade = [0xffffff, 0xf4fbfd, 0xfafdfe][(rand() * 3) | 0]!;
  for (let i = 0; i < n; i++) tri([0, 0, 0], top[(i + 1) % n]!, top[i]!, shade, true);
  quad(top, edge, 0xffffff);
  quad(edge, mid, 0x8fe6f5);
  quad(mid, low, 0x3fc0e2);
  quad(low, base, 0x1b86c4);
  quad(foam0, foam1, 0xf2fcff);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}
function crackShape(t: Tile, rand: () => number) {
  const n = t.poly.length / 2,
    pos: number[] = [],
    cx = (rand() - 0.5) * 0.3,
    cz = (rand() - 0.5) * 0.3,
    seg = (x0: number, z0: number, x1: number, z1: number, w0: number, w1: number) => {
      const l = Math.hypot(x1 - x0, z1 - z0) || 1,
        px = -(z1 - z0) / l,
        pz = (x1 - x0) / l,
        a = [x0 + px * w0, 0, z0 + pz * w0],
        b = [x0 - px * w0, 0, z0 - pz * w0],
        c = [x1 - px * w1, 0, z1 - pz * w1],
        d = [x1 + px * w1, 0, z1 + pz * w1];
      pos.push(...a, ...d, ...c, ...a, ...c, ...b);
    };
  for (let i = 0; i < n; i++) {
    const f = 0.25 + rand() * 0.5,
      ax = t.poly[i * 2]! - t.x,
      az = t.poly[i * 2 + 1]! - t.z,
      bx = t.poly[((i + 1) % n) * 2]! - t.x,
      bz = t.poly[((i + 1) % n) * 2 + 1]! - t.z,
      ex = lerp(ax, bx, f) * 0.86,
      ez = lerp(az, bz, f) * 0.86;
    let x = cx,
      z = cz,
      w = 0.095;
    for (let k = 1; k <= 3; k++) {
      const u = k / 3,
        j = k < 3 ? 0.17 : 0,
        nx = lerp(cx, ex, u) + (rand() - 0.5) * 2 * j,
        nz = lerp(cz, ez, u) + (rand() - 0.5) * 2 * j;
      seg(x, z, nx, nz, w, w * 0.72);
      if (k === 2 && rand() < 0.8) {
        const a = Math.atan2(nz - z, nx - x) + (rand() < 0.5 ? 0.8 : -0.8),
          l = 0.16 + rand() * 0.16;
        seg(nx, nz, nx + Math.cos(a) * l, nz + Math.sin(a) * l, w * 0.65, 0.012);
      }
      x = nx;
      z = nz;
      w *= 0.72;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}
function crownShape() {
  const n = 14,
    pos: number[] = [];
  for (let i = 0; i < n; i++) {
    const p = (k: number, r: number, y: number) => {
        const a = (k / n) * Math.PI * 2;
        return [Math.cos(a) * r, y, Math.sin(a) * r];
      },
      a = p(i, 0.42, 0),
      b = p(i + 1, 0.42, 0),
      c = p(i + 1, 0.55, 0.55),
      d = p(i, 0.55, 0.55),
      tip = p(i + 0.5, 0.78, i % 2 ? 1 : 0.82);
    pos.push(...a, ...b, ...c, ...a, ...c, ...d, ...d, ...c, ...tip);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}
