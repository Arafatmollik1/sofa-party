import * as THREE from 'three';
import { shapePoints } from '../../src/shared/look';
import type { GameContext } from '../../src/shared/types';
import { nameTag, type Figure } from '../../src/tv/kit/figure';
import { damp, dampAngle } from '../../src/tv/kit/math';
import { addLights } from '../../src/tv/kit/stage';
import { T, type Events, type Sim } from './sim';

// The game's own colour world. Bright and toy-like: pick a few strong colours and stay with them.
const C = { sky: 0x7fd4f5, sea: 0x2fa8e0, board: 0xfff1cf, rim: 0xff6f59, paint: 0xffd98a, star: 0xffc21f };
const GOLD = [0xffc21f, 0xfff3b0, 0xffffff];
const DUST = [0xffffff, 0xf3e3c3];
const FLAT = -Math.PI / 2;
const O = new THREE.Object3D(); // scratch object for placing instances, made once so the frame loop allocates nothing

/** Everything the players see, hear and feel. Nothing in here can change who wins. */
export class View implements Events {
  private figs: Figure[];
  private stars: THREE.Mesh[];
  private rings: THREE.InstancedMesh;
  private t = 0;
  private left = T.time;
  private winners: number[] = [];

  constructor(
    private ctx: GameContext,
    private sim: Sim,
  ) {
    const { scene, players } = ctx;
    // Toy-like materials: smooth and saturated, never shiny metal or rough stone.
    const mat = (color: number, roughness = 0.5) => new THREE.MeshStandardMaterial({ color, roughness });
    const add = (g: THREE.BufferGeometry, m: THREE.Material, y = 0, flat = false) => {
      const mesh = new THREE.Mesh(g, m);
      mesh.position.y = y;
      if (flat) mesh.rotation.x = FLAT;
      mesh.receiveShadow = true;
      scene.add(mesh);
    };
    scene.background = new THREE.Color(C.sky);
    addLights(scene, T.radius + 3, { ground: 0x9fd8ef }); // the one light that casts shadows
    add(new THREE.CircleGeometry(60, 48), mat(C.sea, 0.35), -1.2, true);
    add(new THREE.CylinderGeometry(T.radius + 0.5, T.radius + 0.9, 1, 64), mat(C.rim), -0.62);
    add(new THREE.CylinderGeometry(T.radius, T.radius, 0.3, 64), mat(C.board), -0.15);
    add(new THREE.RingGeometry(T.radius * 0.55, T.radius * 0.55 + 0.3, 64), mat(C.paint, 0.7), 0.01, true);
    const outline = new THREE.Shape(shapePoints(3).map(([x, y]) => new THREE.Vector2(x, y))); // seat 3's shape is a star
    add(new THREE.ShapeGeometry(outline).scale(1.6, 1.6, 1), mat(C.paint, 0.7), 0.01, true);
    // Things that repeat are one instanced mesh: one draw call for all the posts instead of one each.
    const posts = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.2, 0.5, 4, 12), mat(0xffffff, 0.4), 28);
    for (let k = 0; k < posts.count; k++) {
      const a = (k / posts.count) * Math.PI * 2;
      O.position.set(Math.sin(a) * (T.radius + 0.25), 0.2, Math.cos(a) * (T.radius + 0.25));
      O.updateMatrix();
      posts.setMatrixAt(k, O.matrix);
      posts.setColorAt(k, new THREE.Color(k % 2 ? 0xffffff : C.rim));
    }
    posts.castShadow = true;
    // People must find themselves from the sofa: a ring in their colour on the ground, and their name above the head.
    const ringM = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.6, depthWrite: false });
    const ringG = new THREE.RingGeometry(T.body * 1.25, T.body * 1.6, 32).rotateX(FLAT);
    this.rings = new THREE.InstancedMesh(ringG, ringM, players.length);
    this.rings.frustumCulled = false; // instances move, the mesh's own bounds do not
    scene.add(posts, this.rings);
    this.figs = players.map((p, i) => {
      const f = ctx.figure(p); // the shared toy figure, already in the seat colour with the seat's shape on top
      const tag = nameTag(p.name, p.css, 0.5);
      tag.position.y = 2.3;
      f.group.add(tag);
      f.group.scale.setScalar(T.figure);
      this.rings.setColorAt(i, new THREE.Color(p.color));
      return f;
    });
    // One geometry and one material for all the stars.
    const starG = new THREE.ExtrudeGeometry(outline, { depth: 0.3, bevelSize: 0.12, bevelThickness: 0.12 });
    const starM = mat(C.star, 0.3);
    starG.center().scale(0.42, 0.42, 0.42);
    this.stars = sim.stars.map(() => {
      const s = new THREE.Mesh(starG, starM);
      s.castShadow = true;
      s.scale.setScalar(0);
      scene.add(s);
      return s;
    });
    ctx.hud.timer(T.time);
    this.chips();
    this.frame(0);
  }
  private at(i: number, y = 0) {
    return { x: this.sim.p[i]!.x, y, z: this.sim.p[i]!.z };
  }
  private chips() {
    const top = Math.max(1, ...this.sim.p.map(b => b.stars));
    this.ctx.players.forEach((p, i) => {
      const n = this.sim.p[i]!.stars;
      this.ctx.hud.chip(p.id, { value: String(n), lead: n === top });
    });
  }

  /* What happened in the rules, turned into something to see, hear and feel. Every event gets a sound. */
  dash(i: number) {
    const { ctx } = this;
    this.figs[i]!.squash(-0.35); // stretch
    ctx.fx.burst(this.at(i, 0.15), { count: 8, speed: 2.5, up: 1.5, size: 0.11, life: 0.35, colors: DUST });
    ctx.sfx('dash', { volume: 0.55, rate: 0.95 + (i % 4) * 0.05 });
    ctx.tell(ctx.players[i]!.id, { cooldownMs: T.dashCd * 1000 }); // sweeps the button on that player's phone
  }
  take(i: number, star: number) {
    const { ctx } = this;
    const s = this.sim.stars[star]!;
    this.stars[star]!.scale.setScalar(0); // gone from here; frame() lets it pop up at its next place
    this.figs[i]!.squash(0.25);
    this.figs[i]!.setMood('cheer', 0.5);
    ctx.fx.burst({ x: s.x, y: 0.9, z: s.z }, { count: 16, speed: 3.5, up: 4, size: 0.12, colors: GOLD });
    ctx.fx.ring(this.at(i), ctx.players[i]!.color, 1.7);
    ctx.sfx('pickup', { volume: 0.6, rate: 1 + (i % 4) * 0.04 });
    this.chips();
  }
  ram(i: number, who: number, stole: boolean) {
    const { ctx } = this;
    this.figs[who]!.squash(0.5);
    this.figs[who]!.setMood(stole ? 'dizzy' : 'ouch', T.stun);
    ctx.fx.burst(this.at(who, 0.9), { count: stole ? 18 : 8, speed: 4.5, up: 3, colors: stole ? GOLD : DUST });
    if (stole) ctx.fx.shake(0.22); // shake only on the hits that matter
    ctx.sfx(stole ? 'bump_hard' : 'bump_soft', { volume: 0.7 });
    // A note stays on that player's phone until the next one, and has room for 14 characters.
    ctx.tell(ctx.players[who]!.id, stole ? { note: 'Star stolen!', buzz: 140 } : { buzz: 60 });
    if (stole) ctx.tell(ctx.players[i]!.id, { note: 'Got one!' });
    this.chips();
  }
  end() {
    const { ctx } = this;
    this.winners = this.sim.order()[0]!;
    ctx.hud.timer(null);
    ctx.players.forEach((p, i) => {
      const won = this.winners.includes(i);
      this.figs[i]!.setMood(won ? 'cheer' : 'happy');
      this.figs[i]!.arms(won);
      if (won) ctx.fx.confetti(this.at(i, 2), 70);
      ctx.tell(p.id, won ? { mood: 'win', note: 'You win!', buzz: 160 } : { note: 'Round over' });
    });
    const one = this.winners.length === 1 ? ctx.players[this.winners[0]!]! : null;
    ctx.hud.banner(one ? `${one.name} wins the round` : 'A draw!', 2300, one?.seat);
    ctx.sfx('crowd_cheer', { volume: 0.75 });
  }

  /** Every frame, in every phase. While paused dt is 0, so everything here moves by dt and nothing else. */
  frame(dt: number) {
    const { ctx, sim } = this;
    this.t += dt;
    const left = Math.ceil(T.time - sim.t);
    if (ctx.phase === 'play' && left !== this.left) {
      // Once for every new second on the clock; the last ones tick out loud.
      this.left = left;
      ctx.hud.timer(left);
      if (left <= T.last) ctx.sfx('count_tick', { volume: 0.5, rate: 1 + (T.last - left) * 0.04 });
      if (left === 10) ctx.say('v_ten');
    }
    for (let i = 0; i < sim.p.length; i++) {
      const b = sim.p[i]!;
      const f = this.figs[i]!;
      const g = f.group;
      const speed = dt ? Math.hypot(b.x - g.position.x, b.z - g.position.z) / dt : 0;
      // Winners hop for as long as the ending is on screen, so it never looks frozen.
      g.position.set(b.x, this.winners.includes(i) ? Math.abs(Math.sin(this.t * 7 + i)) * 0.5 : 0, b.z);
      g.rotation.y = dampAngle(g.rotation.y, Math.atan2(b.hx, b.hz), 18, dt);
      f.walk(b.stun > 0 ? 0 : speed / T.run);
      // Lean into a dash, fall back when rammed. `body` is for poses, `group` for place and heading.
      const lean = sim.over ? 0 : b.dash > 0 ? 0.45 : b.stun > 0 ? -0.5 : 0;
      f.body.rotation.x = damp(f.body.rotation.x, lean, 16, dt);
      O.position.set(b.x, 0.03, b.z);
      O.updateMatrix();
      this.rings.setMatrixAt(i, O.matrix);
    }
    this.rings.instanceMatrix.needsUpdate = true;
    for (let k = 0; k < this.stars.length; k++) {
      const s = sim.stars[k]!;
      const m = this.stars[k]!;
      if (s.wait > 0) continue;
      m.scale.setScalar(damp(m.scale.x, 1, 10, dt));
      m.position.set(s.x, 0.85 + Math.sin(this.t * 3 + k) * 0.12, s.z);
      m.rotation.y = this.t * 2 + k;
    }
    // Looking from +Z, so that up on the phone is up on the TV. A slow sway keeps the quiet moments before the start alive.
    ctx.camera.position.set(Math.sin(this.t * 0.3) * 1.2, 17.5, 15.4);
    ctx.camera.lookAt(0, 0, -0.5);
  }
}
