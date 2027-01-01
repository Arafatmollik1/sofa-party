// Full flow on a running server: node tools/e2e.mjs <port> <outDir> [phones]
import { launch, slow, tvView, watch } from './browser.mjs';
import { networkInterfaces } from 'node:os';
const [port, out, count = '4'] = process.argv.slice(2),
  ip = Object.values(networkInterfaces())
    .flat()
    .find(a => a.family === 'IPv4' && !a.internal && /^(192\.168|10\.|172\.)/.test(a.address)).address;
const b = await launch(),
  errs = [],
  ok = (n, v) => {
    console.log(`${v ? 'ok  ' : 'FAIL'} ${n}`);
    if (!v) process.exitCode = 1;
  },
  tv = await b.newPage(tvView(1920, 1080));
tv.setDefaultTimeout(slow(8000));
errs.push(watch(tv, 'tv'));
await tv.goto(`http://localhost:${port}/tv`);
await tv.waitForSelector('.qr svg');
await tv.waitForTimeout(700);
await tv.screenshot({ path: `${out}/tv-empty.png` });
const code = (await tv.textContent('.addr span:last-child')).replace('Code ', '').trim(),
  names = ['Aino', 'Väinö', 'Rahan', 'Tanjina', 'Mummo', 'Eetu', 'Leo', 'Wilhelmiina'],
  phones = [];
const phone = async (i, k = code) => {
  const c = await b.newContext({
      viewport: { width: 390, height: 780 },
      hasTouch: true,
      isMobile: true,
      deviceScaleFactor: 2,
    }),
    p = await c.newPage();
  p.setDefaultTimeout(slow(8000));
  errs.push(watch(p, `phone${i}`));
  await p.goto(`http://${ip}:${port}/play${k ? `?k=${k}` : ''}`);
  return p;
};
const wrong = await phone(99, 'ZZZZ');
await wrong.waitForSelector('#c');
ok('wrong code asks for the code', await wrong.isVisible('.err'));
await wrong.context().close();
for (let i = 0; i < +count; i++) {
  const p = await phone(i);
  await p.waitForSelector('#n');
  if (i === 0) await p.screenshot({ path: `${out}/ph-join.png` });
  await p.fill('#n', names[i]);
  await p.locator(`[data-f="${(i * 3) % 8}"]`).tap();
  await p.locator('button.big').tap();
  await p.waitForSelector('main.lobby');
  phones.push(p);
}
await tv.waitForTimeout(1500);
await tv.screenshot({ path: `${out}/tv-lobby.png` });
const [a, z] = [phones[0], phones[1]];
await a.screenshot({ path: `${out}/ph-leader.png` });
if (z) await z.screenshot({ path: `${out}/ph-guest.png` });
ok('first phone is the leader', await a.isVisible('#go'));
if (z) ok('second phone is not', !(await z.isVisible('#go')));
for (const [id, pad] of [
  ['bumper-ice', 'aim'],
  ['rock-shootout', 'steer'],
  ['steal-the-crown', 'steer'],
  ['ring-rumble', 'steer'],
].filter(g => !process.env.ONLY || process.env.ONLY === g[0])) {
  // The last game is played with the sides swapped on this phone. Its touches below are mirrored too.
  const swap = id === 'ring-rumble',
    side = x => (swap ? 1 - x : x);
  if (swap) {
    await a.locator('.lobby .cog').tap();
    await a.locator('[data-swap="1"]').tap();
    await a.screenshot({ path: `${out}/ph-settings.png` });
    await a.locator('#done').tap();
    ok('settings close', !(await a.isVisible('.sheet')));
  }
  await a.locator(`[data-g="${id}"]`).tap();
  await tv.waitForFunction(g => window.sofa.shell.game === g, id);
  await a.waitForTimeout(150);
  await a.locator('#go').tap();
  await a.waitForSelector('#skip');
  await tv.waitForTimeout(500);
  if (pad === 'aim') {
    await tv.screenshot({ path: `${out}/tv-intro.png` });
    await a.screenshot({ path: `${out}/ph-intro.png` });
  }
  await a.locator('#skip').tap();
  await a.waitForSelector(`.pad.${pad}`);
  await tv.waitForFunction(() => window.sofa.round?.phase === 'play');
  const box = await a.locator('.zone').boundingBox(),
    cdp = await a.context().newCDPSession(a),
    touch = (type, pts) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: pts.map(([x, y], i) => ({ x: box.x + box.width * side(x), y: box.y + box.height * y, id: i })),
      });
  await touch('touchStart', [[0.25, 0.6]]);
  await touch('touchMove', [[0.25, 0.48]]);
  if (pad !== 'aim')
    await touch('touchStart', [
      [0.25, 0.48],
      [0.8, 0.6],
    ]);
  await a.waitForTimeout(120);
  await a.screenshot({ path: `${out}/ph-pad-${pad}${swap ? '-swapped' : ''}.png` });
  const mid = await tv.evaluate(pid => window.sofa.pad(pid), await a.evaluate(() => window.sofaPhone.me.id));
  await touch('touchEnd', []);
  await a.waitForTimeout(150);
  const after = await tv.evaluate(pid => window.sofa.pad(pid), await a.evaluate(() => window.sofaPhone.me.id));
  ok(
    `${pad}: TV sees the touch ${JSON.stringify(mid)}`,
    pad === 'halves' ? mid.l && mid.r : mid.held && mid.y < -0.4 && Math.abs(mid.x) < 0.1 && (pad !== 'steer' || mid.r),
  );
  if (swap) {
    ok('sides swapped', await a.isVisible('.pad.swap'));
    if (z) ok('only on this phone', !(await z.isVisible('.pad.swap')));
    // Back again in the middle of the round, then the same touches on the usual sides.
    await a.locator('.pad .cog').tap();
    await a.screenshot({ path: `${out}/ph-settings-play.png` });
    await a.locator('[data-swap="0"]').tap();
    await a.locator('#done').tap();
    const press = { x: box.x + box.width * 0.8, y: box.y + box.height * 0.6, id: 0 };
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [press] });
    await a.waitForTimeout(120);
    const back = await tv.evaluate(pid => window.sofa.pad(pid), await a.evaluate(() => window.sofaPhone.me.id));
    ok('swapping back works during a round', back.r && !back.held);
    await touch('touchEnd', []);
  }
  ok(`${pad}: released`, !after.held && !after.l && !after.r && after.x === 0);
  if (pad === 'aim') {
    await a.locator('.hold').tap();
    await a.waitForSelector('#res');
    const t = await tv.evaluate(() => window.sofa.round.time);
    await tv.waitForTimeout(400);
    ok('pause freezes the game', t === (await tv.evaluate(() => window.sofa.round.time)));
    await a.locator('#res').tap();
    await a.waitForSelector('.pad');
    if (z) {
      await z.reload();
      await z.waitForSelector('.pad', { timeout: slow(4000) });
      ok('reload returns to the same seat', (await z.evaluate(() => window.sofaPhone.me.seat)) === 1);
    }
  }
  if (process.env.FULL) {
    await tv.waitForFunction(() => window.sofa.shell.screen === 'scores', null, { timeout: slow(120000) });
    await tv.waitForTimeout(700);
    if (pad === 'aim') {
      await tv.screenshot({ path: `${out}/tv-scores.png` });
      await a.screenshot({ path: `${out}/ph-scores.png` });
    }
    while ((await tv.evaluate(() => window.sofa.shell.screen)) !== 'podium') {
      if (await a.isVisible('#skip'))
        await a
          .locator('#skip')
          .tap()
          .catch(() => {});
      await tv.waitForTimeout(250);
    }
    await tv.waitForTimeout(1500);
    await tv.screenshot({ path: `${out}/tv-podium-${pad}.png` });
    await a.screenshot({ path: `${out}/ph-podium.png` });
    await a.locator('#quit').tap();
  } else {
    await a.locator('.hold').tap();
    await a.locator('#quit').tap();
  }
  await a.waitForSelector('main.lobby');
  await tv.waitForSelector('.lobby', { state: 'attached' });
  ok(`${id}: back in the lobby`, true);
}
await a.context().close();
if (z) {
  await z.waitForSelector('#go', { timeout: slow(6000) });
  ok('host role moves on when the host leaves', true);
}
const e = errs.flat().map(x => x.slice(0, 220));
ok(`no page errors ${e.slice(0, 5).join(' | ')}`, !e.length);
await b.close();
