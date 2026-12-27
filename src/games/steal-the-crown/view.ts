import * as THREE from 'three';
import type { GameContext } from '../../shared/types';
import { nameTag, type Figure } from '../../tv/kit/figure';
import { clamp, damp, dampAngle, easeOut, lerp } from '../../tv/kit/math';
import { addLights } from '../../tv/kit/stage';
import { canvas, crownGeometry } from './build';
import { buildSet, DOOR_TONES, type SetPieces } from './set';
import type { Events, Sim } from './sim';
import { T } from './tuning';

const GOLD = [0xffc21f, 0xffe27a, 0xffa91f],
  DUST = [0xfff4da, 0xe9d3a8],
  WOOD = [0xc98745, 0xe0a865, 0x9a5f2c],
  WATER = [0xbff1ff, 0x5cc9e8, 0xffffff];
const S = T.figure,
  HEAD = 1.5 * S,
  COLS = 7,
  ROWS = 6,
  PITCH = (T.camPitch * Math.PI) / 180;
interface Look {
  f: Figure;
  top: THREE.Object3D;
  cape: THREE.BufferGeometry;
  tag: THREE.Sprite;
  rot: number;
  fall: number;
  sway: number;
  lift: number;
  dip: number;
  step: number;
}
const O = new THREE.Object3D(),
  Q = new THREE.Color(),
  P = { x: 0, y: 0, z: 0 };
const at = (x: number, y: number, z: number) => {
  P.x = x;
  P.y = y;
  P.z = z;
  return P;
};

/** Draws the simulation. Nothing in here can change who wins. */
export class View implements Events {
  private looks: Look[];
  private set: SetPieces;
  private t = 0;
  private drawn = 0;
  private stepped = 0;
  private ended = false;
  private crown = new THREE.Group();
  private column: THREE.Mesh;
  private glow: THREE.Mesh;
  private glint: THREE.Sprite;
  private bubble: THREE.Mesh;
  private twice: THREE.Sprite;
  private rings: THREE.InstancedMesh;
  private stars: THREE.InstancedMesh;
  private cx = 0;
  private cy = 0;
  private cz = 0;
  private jump = 1;
  private jx = 0;
  private jy = 0;
  private jz = 0;
  private fx = 0;
  private fz = 0;
  private spark = 0;
  private champ = -1;
  private crateY: number[];
  private lastVoice = -99;
  private lastBanner = -99;
  private zoom = 0;
  private shownLead = -1;

  constructor(
    private ctx: GameContext,
    private sim: Sim,
  ) {
    const { scene, players } = ctx,
      a = sim.a;
    scene.background = new THREE.Color(0x6dbd49);
    const { hemi, sun } = addLights(scene, 13, { sky: 0xeaf6ff, ground: 0xc9a86a, sun: 0xffeccb, intensity: 2.7 });
    hemi.intensity = 1.25;
    sun.position.set(8, 15, 5.5);
    this.set = buildSet(scene, a);
    this.crateY = sim.crates.map(() => 0);
    const base = (COLS + 1) * (ROWS + 1),
      idx: number[] = [];
    for (let r = 0; r < ROWS; r++)
      for (let c = 0; c < COLS; c++) {
        const q = r * (COLS + 1) + c;
        idx.push(q, q + COLS + 1, q + 1, q + 1, q + COLS + 1, q + COLS + 2);
      }
    this.looks = players.map((p, i) => {
      const f = ctx.figure(p),
        b = sim.p[i]!;
      f.group.scale.setScalar(S);
      f.group.position.set(b.x, 0, b.z);
      const rot = Math.atan2(b.hx, b.hz);
      f.group.rotation.y = rot;
      const cape = new THREE.BufferGeometry();
      cape.setAttribute('position', new THREE.BufferAttribute(new Float32Array(base * 3), 3));
      cape.setIndex(idx);
      const m = new THREE.Mesh(
        cape,
        new THREE.MeshStandardMaterial({
          color: new THREE.Color(p.color).multiplyScalar(0.78),
          roughness: 0.6,
          side: THREE.DoubleSide,
        }),
      );
      m.castShadow = true;
      m.frustumCulled = false;
      f.body.add(m);
      const tag = nameTag(p.name, p.css, 0.56);
      scene.add(tag);
      const top = f.body.children.find(o => o instanceof THREE.Group)!;
      top.rotation.order = 'YXZ';
      return { f, top, cape, tag, rot, fall: 0, sway: i * 1.3, lift: 0, dip: 0, step: 0 };
    });
    const g = crownGeometry(),
      gold = new THREE.Mesh(
        g.gold,
        new THREE.MeshStandardMaterial({
          color: 0xffbf1a,
          metalness: 0.3,
          roughness: 0.24,
          emissive: 0x8a4a00,
          emissiveIntensity: 0.6,
          side: THREE.DoubleSide,
        }),
      ),
      red = new THREE.Mesh(
        g.red,
        new THREE.MeshStandardMaterial({
          color: 0xe01233,
          roughness: 0.15,
          emissive: 0x6a0010,
          emissiveIntensity: 0.5,
        }),
      );
    gold.castShadow = true;
    this.crown.add(gold, red);
    scene.add(this.crown);
    const beam = canvas(8, 256, (c, w, h) => {
      const q = c.createLinearGradient(0, 0, 0, h);
      q.addColorStop(0, 'rgba(255,196,20,0)');
      q.addColorStop(0.45, 'rgba(255,190,10,.5)');
      q.addColorStop(1, 'rgba(255,176,0,1)');
      c.fillStyle = q;
      c.fillRect(0, 0, w, h);
    });
    this.column = new THREE.Mesh(
      new THREE.CylinderGeometry(0.52, 0.52, 9, 28, 1, true),
      new THREE.MeshBasicMaterial({ map: beam, transparent: true, depthWrite: false, side: THREE.DoubleSide }),
    );
    this.column.renderOrder = 6;
    const rays = canvas(256, 256, (c, w) => {
      c.translate(w / 2, w / 2);
      for (let i = 0; i < 12; i++) {
        c.rotate(Math.PI / 6);
        c.fillStyle = 'rgba(255,190,20,.95)';
        c.beginPath();
        c.moveTo(-9, -72);
        c.lineTo(9, -72);
        c.lineTo(0, i % 2 ? -122 : -104);
        c.fill();
      }
      c.strokeStyle = 'rgba(255,190,20,1)';
      c.lineWidth = 13;
      c.beginPath();
      c.arc(0, 0, 66, 0, 7);
      c.stroke();
    });
    this.glow = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: rays, transparent: true, depthWrite: false }),
    );
    this.glow.rotation.x = -Math.PI / 2;
    this.glow.renderOrder = 2;
    this.glint = new THREE.Sprite(
      new THREE.SpriteMaterial({
        transparent: true,
        depthTest: false,
        map: canvas(128, 128, (c, w) => {
          c.translate(w / 2, w / 2);
          c.fillStyle = '#fffdf0';
          c.beginPath();
          for (let i = 0; i < 16; i++) {
            const r = i % 4 === 0 ? 60 : i % 2 ? 9 : 16;
            c.lineTo(Math.cos(i * 0.3927) * r, Math.sin(i * 0.3927) * r);
          }
          c.fill();
        }),
      }),
    );
    this.glint.renderOrder = 22;
    this.bubble = new THREE.Mesh(
      new THREE.SphereGeometry(1, 28, 20),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { t: { value: 0 }, k: { value: 0 } },
        vertexShader:
          'varying vec3 n; varying vec3 v; varying vec3 p; void main(){ vec4 m = modelViewMatrix * vec4(position, 1.); n = normalize(normalMatrix * normal); v = normalize(-m.xyz); p = position; gl_Position = projectionMatrix * m; }',
        fragmentShader:
          'uniform float t; uniform float k; varying vec3 n; varying vec3 v; varying vec3 p; void main(){ float r = pow(1. - abs(dot(n, v)), 1.8); float s = smoothstep(.75, 1., sin(p.y * 7. + p.x * 3. - t * 11.)); gl_FragColor = vec4(mix(vec3(1., .82, .25), vec3(1., .99, .88), s), k * clamp(r + s * .42 + .06, 0., .95)); }',
      }),
    );
    this.bubble.renderOrder = 8;
    this.twice = nameTag('x2', '#FFD11A', 0.95);
    const ring = canvas(128, 128, c => {
      const q = c.createRadialGradient(64, 64, 26, 64, 64, 62);
      q.addColorStop(0, 'rgba(255,255,255,.1)');
      q.addColorStop(0.55, 'rgba(255,255,255,.55)');
      q.addColorStop(0.72, 'rgba(255,255,255,1)');
      q.addColorStop(0.86, 'rgba(255,255,255,1)');
      q.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = q;
      c.beginPath();
      c.arc(64, 64, 63, 0, 7);
      c.fill();
    });
    const flatG = new THREE.PlaneGeometry(1, 1);
    flatG.rotateX(-Math.PI / 2);
    this.rings = new THREE.InstancedMesh(
      flatG,
      new THREE.MeshBasicMaterial({ map: ring, transparent: true, depthWrite: false }),
      players.length,
    );
    this.rings.frustumCulled = false;
    this.rings.renderOrder = 1;
    players.forEach((p, i) => this.rings.setColorAt(i, Q.set(p.color)));
    const pt: THREE.Vector2[] = [];
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 0.45 : 1;
      pt.push(new THREE.Vector2(Math.sin(i * 0.6283) * r, Math.cos(i * 0.6283) * r));
    }
    this.stars = new THREE.InstancedMesh(
      new THREE.ExtrudeGeometry(new THREE.Shape(pt), { depth: 0.4, bevelEnabled: false }),
      new THREE.MeshStandardMaterial({ color: 0xffdf3a, emissive: 0xb07a00, emissiveIntensity: 0.6, roughness: 0.4 }),
      players.length * 3,
    );
    this.stars.frustumCulled = false;
    scene.add(this.column, this.glow, this.glint, this.bubble, this.twice, this.rings, this.stars);
    this.cy = this.set.crownY;
    ctx.hud.timer(T.time);
    for (const p of players) ctx.hud.chip(p.id, { value: '0.0' });
  }
  private id(i: number) {
    return this.ctx.players[i]!.id;
  }
  private pos(i: number, y: number) {
    const b = this.sim.p[i]!;
    return at(b.x, y, b.z);
  }
  private toss() {
    this.jump = 0;
    this.jx = this.cx;
    this.jy = this.cy;
    this.jz = this.cz;
  }

  /* ---- what happened ---- */
  dash(i: number) {
    const { ctx } = this,
      l = this.looks[i]!,
      b = this.sim.p[i]!;
    l.f.squash(-0.45);
    ctx.fx.burst(at(b.x - b.dx * 0.4, 0.15, b.z - b.dz * 0.4), {
      count: 9,
      speed: 2.2,
      up: 1.4,
      size: 0.15,
      life: 0.4,
      gravity: 1,
      drag: 3,
      colors: DUST,
    });
    ctx.sfx('dash', { volume: 0.5, rate: 0.95 + (i % 4) * 0.05 });
    ctx.tell(this.id(i), { cooldownMs: T.dashCd * 1000 });
  }
  steal(i: number, from: number) {
    const { ctx } = this,
      a = this.looks[i]!,
      b = this.looks[from]!;
    this.toss();
    a.f.squash(0.5);
    a.f.setMood('cheer', 1.1);
    b.f.squash(0.75);
    b.f.setMood('dizzy', T.stealStun + 0.15);
    ctx.fx.burst(this.pos(from, HEAD), { count: 26, speed: 5, up: 5, size: 0.13, life: 0.7, colors: GOLD });
    ctx.fx.ring(this.pos(from, 0), 0xffc21f, 2.6, 0.45);
    ctx.fx.shake(0.22);
    ctx.sfx('crown_grab');
    ctx.sfx('stun', { volume: 0.6 });
    this.told(i, from);
    if (ctx.time - this.lastVoice > T.voiceGap && this.sim.left > T.double + 1.2) {
      this.lastVoice = ctx.time;
      ctx.say('v_crown_stolen');
    }
  }
  private told(i: number, from = -1) {
    this.ctx.tell(this.id(i), { note: 'Run!', buzz: 60 });
    this.ctx.players.forEach((p, k) => {
      if (k !== i) this.ctx.tell(p.id, k === from ? { note: 'Get the crown!', buzz: 160 } : { note: 'Get the crown!' });
    });
  }
  grab(i: number) {
    const { ctx } = this;
    this.toss();
    this.looks[i]!.f.squash(0.4);
    this.looks[i]!.f.setMood('cheer', 0.9);
    ctx.fx.burst(this.pos(i, HEAD), { count: 18, speed: 3.4, up: 4, size: 0.12, colors: GOLD });
    ctx.fx.ring(this.pos(i, 0), 0xffc21f, 2.2);
    ctx.sfx('crown_grab', { rate: 1.08 });
    this.told(i);
  }
  bump(i: number, j: number, soft: boolean) {
    const { ctx } = this,
      a = this.sim.p[i]!,
      b = this.sim.p[j]!;
    this.looks[i]!.f.squash(0.35);
    this.looks[j]!.f.squash(soft ? 0.3 : 0.6);
    if (!soft) {
      this.looks[j]!.f.setMood('ouch', 0.6);
      ctx.tell(this.id(j), { buzz: 70 });
    }
    ctx.fx.burst(at((a.x + b.x) / 2, 0.9, (a.z + b.z) / 2), {
      count: soft ? 6 : 12,
      speed: 3.6,
      up: 2.4,
      size: 0.12,
      life: 0.35,
      colors: [0xffffff, 0xfff0a8],
    });
    ctx.sfx(soft ? 'bump_soft' : 'bump_hard', { volume: soft ? 0.5 : 0.65, rate: 1.05 });
  }
  parry(i: number, j: number) {
    const { ctx } = this;
    this.looks[i]!.f.squash(0.3);
    this.looks[j]!.f.squash(0.7);
    this.looks[j]!.f.setMood('ouch', 0.8);
    ctx.fx.burst(this.pos(j, 0.9), { count: 18, speed: 5, up: 3, size: 0.13, life: 0.45, colors: [0xffffff, ...GOLD] });
    ctx.fx.ring(this.pos(i, 0), 0xffffff, 2.3, 0.35);
    ctx.fx.shake(0.2);
    ctx.sfx('bump_hard', { rate: 0.9 });
    ctx.tell(this.id(j), { buzz: 90 });
  }
  clang(i: number, j: number) {
    const { ctx } = this;
    this.looks[i]!.f.squash(0.45);
    this.looks[i]!.f.setMood('ouch', 0.4);
    ctx.fx.ring(this.pos(j, 0.6), 0xfff3c0, 1.7, 0.3);
    ctx.sfx('bump_soft', { rate: 1.35 });
  }
  arm(i: number) {
    const { ctx } = this;
    this.looks[i]!.f.squash(0.7);
    this.looks[i]!.f.setMood('ouch', 0.8);
    ctx.fx.burst(this.pos(i, 0.8), {
      count: 14,
      speed: 4.4,
      up: 3,
      size: 0.13,
      life: 0.45,
      colors: [0xffffff, 0xee5a36],
    });
    ctx.sfx('bump_hard', { rate: 0.8 });
    ctx.tell(this.id(i), { buzz: 90 });
  }
  splash(i: number) {
    const { ctx } = this;
    this.looks[i]!.fall = 1e-3;
    this.looks[i]!.f.setMood('ouch', 1);
    const b = this.sim.p[i]!,
      x = b.x,
      z = b.z;
    ctx.fx.burst(at(x, -0.6, z), { count: 34, speed: 3, up: 7.5, size: 0.16, life: 0.85, gravity: 13, colors: WATER });
    ctx.fx.ring(at(x, -0.7, z), 0xffffff, 1.9, 0.7);
    ctx.sfx('splash');
    ctx.tell(this.id(i), { note: 'Splash!', buzz: 200 });
  }
  back(i: number) {
    const { ctx } = this,
      l = this.looks[i]!;
    l.fall = 0;
    l.dip = 1;
    l.f.setMood('happy');
    ctx.fx.ring(this.pos(i, 0), ctx.players[i]!.color, 1.8);
    ctx.sfx('respawn', { volume: 0.6 });
    ctx.tell(this.id(i), { note: 'Get the crown!' });
  }
  drop() {
    this.toss();
    this.ctx.sfx('crown_drop');
    this.ctx.players.forEach(p => this.ctx.tell(p.id, { note: 'Get the crown!' }));
  }
  hop() {
    this.toss();
    this.ctx.fx.burst(at(this.cx, 0.5, this.cz), { count: 14, speed: 2.5, up: 3, size: 0.1, colors: GOLD });
    this.ctx.sfx('crown_drop', { rate: 1.3, volume: 0.7 });
  }
  smash(c: number) {
    const k = this.sim.crates[c]!;
    this.ctx.fx.burst(at(k.x, 0.5, k.z), {
      count: 26,
      speed: 4.6,
      up: 4.6,
      size: 0.19,
      life: 0.8,
      gravity: 13,
      colors: WOOD,
      floor: 0.06,
    });
    this.ctx.fx.shake(0.14);
    this.ctx.sfx('bump_hard', { rate: 1.3, volume: 0.8 });
  }
  crate(c: number) {
    this.crateY[c] = 6;
  }
  door(i: number, from: number, to: number) {
    const { ctx } = this,
      D = this.sim.a.doors,
      a = D[from]!,
      b = D[to]!,
      c = [DOOR_TONES[a.tone]!, 0xffffff];
    for (const d of [a, b])
      ctx.fx.burst(at(d.x + d.nx * 0.5, 0.9, d.z + d.nz * 0.5), {
        count: 14,
        speed: 2.6,
        up: 2.6,
        size: 0.12,
        life: 0.45,
        gravity: 2,
        colors: c,
      });
    this.looks[i]!.f.squash(-0.5);
    this.looks[i]!.rot = Math.atan2(b.nx, b.nz);
    if (this.sim.wearer === i) this.toss();
    ctx.sfx('pickup', { volume: 0.45, rate: 0.85 });
  }
  lead(i: number, first: boolean) {
    const { ctx } = this;
    if (
      first ||
      ctx.time - this.lastBanner < T.bannerGap ||
      this.sim.left < 1.5 ||
      Math.abs(this.sim.left - T.double) < 1.8
    )
      return;
    this.lastBanner = ctx.time;
    const p = ctx.players[i]!;
    ctx.hud.banner(`${p.name} leads`, 1200, p.seat);
    ctx.sfx('crowd_ooh', { volume: 0.35 });
  }
  second(left: number) {
    const { ctx } = this;
    ctx.hud.timer(left);
    if (left === T.double) {
      ctx.say('v_ten');
      ctx.hud.banner('Double points!', 1700);
      ctx.sfx('boost', { volume: 0.6 });
      for (const l of this.looks) l.f.setMood('focus');
    }
    if (left <= T.double && left > 0) ctx.sfx('count_tick', { volume: 0.55, rate: 1 + (T.double - left) * 0.06 });
  }
  end() {
    const { ctx, sim } = this;
    this.ended = true;
    const o = sim.order(),
      top = o[0]!;
    ctx.hud.timer(null);
    this.champ = top.length === 1 ? top[0]! : -1;
    this.toss();
    sim.p.forEach((b, i) => {
      const won = top.includes(i),
        l = this.looks[i]!;
      l.f.setMood(won ? 'cheer' : i % 2 ? 'happy' : 'ouch');
      l.f.arms(won);
      l.f.squash(0.4);
      ctx.tell(
        this.id(i),
        won ? { mood: 'win', note: 'Round won!', buzz: 200 } : { note: `${b.score.toFixed(1)} seconds` },
      );
    });
    for (const i of top) ctx.fx.confetti(this.pos(i, 2), 90);
    ctx.sfx('crowd_cheer', { volume: 0.8 });
    const p = ctx.players[top[0]!]!;
    ctx.hud.banner(
      top.length > 1 ? "It's a tie" : `${p.name} wins the round`,
      2300,
      top.length > 1 ? undefined : p.seat,
    );
  }

  /** Called once per simulation step, so drawing can blend between the last two. */
  tick() {
    this.stepped += 1 / 60;
    const { ctx, sim } = this,
      c = sim.crown;
    if (sim.over) return;
    if (c.s === 'held' || this.shownLead !== sim.lead) {
      const l = sim.lead;
      for (const k of [c.by, l, this.shownLead])
        if (k >= 0) ctx.hud.chip(this.id(k), { value: sim.p[k]!.score.toFixed(1), lead: k === l });
      this.shownLead = l;
    }
    if (sim.left <= T.double && !(sim.n % 30) && sim.left < 5 && sim.n % 60)
      ctx.sfx('count_tick', { volume: 0.35, rate: 1.7 });
  }

  frame(dt: number) {
    const { ctx, sim, set } = this;
    this.t += dt;
    const t = this.t,
      playing = ctx.phase === 'play' || ctx.phase === 'over';
    this.drawn += dt;
    if (this.drawn < this.stepped) this.drawn = this.stepped;
    else if (this.drawn > this.stepped + 1 / 60) this.drawn = this.stepped + 1 / 60;
    const mix = playing ? clamp((this.drawn - this.stepped) * 60, 0, 1) : 1;
    set.move(t, dt);
    if (set.armPivot) set.armPivot.rotation.y = -(sim.arm + (playing ? (mix - 1) * (sim.a.arm!.speed / 60) : 0));
    const wearer = sim.wearer;
    let stars = 0;
    for (let i = 0; i < this.looks.length; i++) {
      const l = this.looks[i]!,
        b = sim.p[i]!,
        g = l.f.group,
        x = lerp(b.px, b.x, mix),
        z = lerp(b.pz, b.z, mix),
        v = Math.hypot(b.vx, b.vz),
        held = i === wearer,
        won = this.ended && i === this.champ;
      let y = 0;
      if (l.dip > 0) {
        l.dip = Math.max(0, l.dip - dt * 3);
        y = l.dip * l.dip * 3.2;
        if (!l.dip) l.f.squash(0.6);
      }
      if (l.fall) {
        l.fall += dt;
        y = -l.fall * l.fall * 9;
        g.visible = l.fall < 0.4;
        g.rotation.y += dt * 6;
      } else {
        g.visible = true;
        l.rot = dampAngle(l.rot, this.ended ? 0 : Math.atan2(b.hx, b.hz), this.ended ? 6 : 20, dt);
        g.rotation.y = l.rot;
      }
      l.top.rotation.y = -g.rotation.y;
      l.top.rotation.x = -0.62; // the seat shape always faces the sofa
      if (won) y = Math.abs(Math.sin(t * 7)) * 0.7;
      g.position.set(x, y, z);
      if (!this.ended) l.f.arms(held);
      l.f.walk(b.stun > 0 || b.out > 0 ? 0 : b.dash > 0 ? 1.4 : v / T.run);
      const body = l.f.body,
        lean = b.stun > 0 ? -0.12 : b.dash > 0 ? 0.6 : (v / T.run) * 0.17;
      body.rotation.x = damp(body.rotation.x, lean, 16, dt);
      body.rotation.z = damp(body.rotation.z, b.stun > 0 ? Math.sin(t * 17 + i) * 0.22 : 0, 18, dt);
      if (v > 3 && playing && b.dash <= 0 && (l.step -= dt) < 0) {
        l.step = 0.19;
        ctx.fx.burst(at(x - b.hx * 0.35, 0.08, z - b.hz * 0.35), {
          count: 1,
          speed: 0.5,
          up: 0.8,
          size: 0.11,
          life: 0.35,
          gravity: 0.5,
          colors: DUST,
        });
      } else if (b.dash > 0 && dt > 0)
        ctx.fx.burst(at(x, 0.75, z), {
          count: 1,
          speed: 0.3,
          up: 0.2,
          size: 0.2,
          life: 0.28,
          gravity: 0,
          colors: [ctx.players[i]!.color, 0xffffff],
        });
      this.cape(l, clamp((b.dash > 0 ? 1.15 : v / T.run) + (held ? 0.05 : 0), 0, 1.15), dt);
      l.tag.visible = g.visible;
      l.tag.position.set(x, y + (held || won ? 3.18 : 2.42), z);
      const out = b.out > 0,
        pulse = b.prot > 0 && b.stun <= 0 && !this.ended ? 1 + Math.sin(t * 22) * 0.16 : 1;
      O.position.set(x, 0.022, z);
      O.rotation.set(0, 0, 0);
      O.scale.setScalar(out ? 0 : 1.75 * pulse);
      O.updateMatrix();
      this.rings.setMatrixAt(i, O.matrix);
      for (let k = 0; k < 3; k++) {
        const on = b.stun > 0 && !this.ended ? 1 : 0,
          q = t * 7 + k * 2.094;
        O.position.set(x + Math.cos(q) * 0.62, 1.95 + Math.sin(t * 9 + k) * 0.07, z + Math.sin(q) * 0.62);
        O.rotation.set(-0.5, q, 0);
        O.scale.setScalar(on * 0.17);
        O.updateMatrix();
        this.stars.setMatrixAt(stars++, O.matrix);
      }
    }
    this.rings.instanceMatrix.needsUpdate = this.stars.instanceMatrix.needsUpdate = true;
    if (set.crates) {
      sim.crates.forEach((c, i) => {
        let y = this.crateY[i]!;
        if (y > 0) {
          y = this.crateY[i] = Math.max(0, y - dt * (4 + (6 - y) * 5));
          if (!y) ctx.fx.burst(at(c.x, 0.1, c.z), { count: 10, speed: 3, up: 1, size: 0.12, life: 0.35, colors: DUST });
        }
        O.position.set(c.x, y, c.z);
        O.rotation.set(0, c.turn, 0);
        O.scale.setScalar(c.gone > 0 ? 0 : 1);
        O.updateMatrix();
        set.crates!.setMatrixAt(i, O.matrix);
      });
      set.crates.instanceMatrix.needsUpdate = true;
    }
    this.showCrown(dt, mix, wearer);
    this.film(dt);
  }
  private cape(l: Look, speed: number, dt: number) {
    l.lift = damp(l.lift, speed, 7, dt);
    l.sway += dt * (3 + l.lift * 9);
    const p = l.cape.attributes.position as THREE.BufferAttribute,
      a = p.array as Float32Array;
    let k = 0;
    for (let r = 0; r <= ROWS; r++) {
      const v = r / ROWS,
        out = v * v * l.lift;
      for (let c = 0; c <= COLS; c++) {
        const u = (c / COLS) * 2 - 1,
          q = u * (0.98 - v * 0.12 + v * l.lift * 0.05),
          R = 0.42 + v * 0.09,
          w = Math.sin(l.sway - v * 3.4 + u * 1.6) * 0.06 * v * (0.35 + l.lift);
        a[k++] = Math.sin(q) * R * (1 + v * 0.06);
        a[k++] = 1.06 - v * 0.62 + out * 0.3 + w * 0.6 - (1 - Math.abs(u)) * 0.05 * (1 - v);
        a[k++] = -Math.cos(q) * R - out * 0.34 - w;
      }
    }
    p.needsUpdate = true;
    l.cape.computeVertexNormals();
  }
  private showCrown(dt: number, mix: number, wearer: number) {
    const { sim, ctx, set } = this,
      c = sim.crown,
      t = this.t,
      who = this.ended && this.champ >= 0 ? this.champ : wearer;
    let x = c.x,
      z = c.z,
      y = 0.55 + Math.sin(t * 3) * 0.08;
    if (who >= 0) {
      const g = this.looks[who]!.f.group.position;
      x = g.x;
      z = g.z;
      y = g.y + HEAD * this.looks[who]!.f.body.scale.y + 0.2;
    } else if (c.s === 'air') {
      const k = clamp((c.t + (mix - 1) / 60) / c.dur, 0, 1);
      x = lerp(c.fx, c.x, k);
      z = lerp(c.fz, c.z, k);
      y = lerp(HEAD, 0.5, k) + Math.sin(k * Math.PI) * 1.7;
    } else if (c.s === 'stand') y = set.crownY + 0.03 + Math.abs(Math.sin(t * 2.2)) * 0.1;
    if (this.jump < 1) {
      this.jump = Math.min(1, this.jump + dt * (this.ended ? 2.2 : 5));
      const k = easeOut(this.jump);
      x = lerp(this.jx, x, k);
      z = lerp(this.jz, z, k);
      y = lerp(this.jy, y, k) + Math.sin(k * Math.PI) * (this.ended ? 2 : 0.7);
    }
    this.cx = x;
    this.cy = y;
    this.cz = z;
    const last = sim.left <= T.double && !this.ended && sim.t > 0,
      big = (who >= 0 ? 1.12 : 1.28) * (last ? 1.1 + Math.sin(t * 9) * 0.05 : 1);
    this.crown.position.set(x, y, z);
    this.crown.scale.setScalar(big);
    this.crown.rotation.set(
      who >= 0 ? 0.1 : 0.16,
      who >= 0 ? this.looks[who]!.rot : t * 1.6,
      Math.sin(t * 5) * (who >= 0 ? 0.06 : 0),
    );
    if (c.s === 'air' && who < 0) this.crown.rotation.z = t * 9;
    const m = this.column.material as THREE.MeshBasicMaterial;
    m.opacity = damp(m.opacity, who >= 0 ? (last ? 0.72 : 0.58) : 0.95, 8, dt);
    this.column.position.set(x, 5.2 + y, z);
    const w = who >= 0 ? 0.85 : 1.15 + Math.sin(t * 4) * 0.08;
    this.column.scale.set(w, 1, w);
    this.column.visible = !this.ended;
    this.glow.position.set(x, 0.035, z);
    this.glow.rotation.z = t * 0.9;
    this.glow.scale.setScalar((who >= 0 ? 3.3 : 3.0) + Math.sin(t * 6) * 0.14);
    this.glow.visible = c.s !== 'stand' || who >= 0;
    const g = (t * 0.8) % 1;
    this.glint.position.set(x + 0.4 * big, y + 0.62 * big, z + 0.2);
    this.glint.scale.setScalar(g < 0.32 ? Math.sin((g / 0.32) * Math.PI) * 0.95 : 0.001);
    (this.glint.material as THREE.SpriteMaterial).rotation = g * 2;
    const safe = wearer >= 0 && !this.ended ? sim.p[wearer]!.safe : 0,
      u = (this.bubble.material as THREE.ShaderMaterial).uniforms;
    this.bubble.visible = safe > 0;
    if (safe > 0) {
      u.t!.value = t;
      u.k!.value = clamp(safe * 4, 0, 1) * 0.9;
      const s = clamp((T.crownSafe - safe) * 9 + 0.3, 0, 1);
      this.bubble.position.set(x, 1.12, z);
      this.bubble.scale.set(1.05 * s, 1.38 * s, 1.05 * s);
    }
    this.twice.visible = last;
    this.twice.position.set(x + 1.15, y + 0.75, z);
    if (who >= 0 && dt > 0 && (this.spark -= dt) < 0) {
      this.spark = 0.045;
      ctx.fx.burst(at(x, y - 0.1, z), {
        count: 1,
        speed: 0.9,
        up: 1.3,
        size: 0.1,
        life: 0.75,
        gravity: 3,
        spread: 0.35,
        colors: GOLD,
      });
    }
  }
  private film(dt: number) {
    const { ctx } = this,
      cam = ctx.camera,
      play = ctx.phase === 'play',
      t = this.t;
    let x = this.cx,
      z = this.cz;
    if (this.ended && this.champ >= 0) {
      const g = this.looks[this.champ]!.f.group.position;
      x = g.x;
      z = g.z;
    }
    const lean = this.ended ? 0.55 : play ? T.camLean : 0;
    this.fx = damp(this.fx, x * lean, this.ended ? 2.2 : 2.6, dt);
    this.fz = damp(this.fz, z * lean - (this.ended ? 3 : 0), this.ended ? 2.2 : 2.6, dt);
    this.zoom = damp(this.zoom, this.ended ? 7 : play ? 0 : -0.6 + Math.sin(t * 0.5) * 0.35, this.ended ? 2 : 2.4, dt);
    const d = T.camDist - this.zoom,
      drift = play || this.ended ? 0 : Math.sin(t * 0.4) * 0.5;
    cam.position.set(this.fx + drift, Math.sin(PITCH) * d, this.fz - 0.26 + Math.cos(PITCH) * d);
    cam.lookAt(this.fx, 0, this.fz - 0.26);
  }
}
