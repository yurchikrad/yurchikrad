const { chromium } = require('playwright');
// Software WebGL flags so this runs on machines without a GPU (frame rate will be low).
// Usage: npm run build && npx vite preview --port 4173 & node qa/m2-check.cjs [outDir]
const out = (process.argv[2] || require('path').join(__dirname, 'screenshots/m2')) + '/';
require('fs').mkdirSync(out, { recursive: true });
const results = [];
const check = (name, ok, detail = '') => { results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`); };
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 760 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  const ev = (f, a) => page.evaluate(f, a);
  const waitFor = async (f, timeout = 60000, a) => { const t0 = Date.now(); while (Date.now() - t0 < timeout) { if (await ev(f, a)) return true; await page.waitForTimeout(400); } return false; };
  const shot = (n) => page.screenshot({ path: out + n + '.png' });
  const toasts = () => ev(() => [...document.querySelectorAll('.toast')].map((t) => t.textContent));

  await page.goto('http://localhost:4173/?qa=1');
  await page.waitForTimeout(3000);
  await page.click('#btn-enter');
  await page.waitForTimeout(2500);
  check('intro dismissed, first-visit welcome', (await toasts()).some((t) => t.includes('first time')));
  await shot('10-follow');

  // Camera: drag orbit + wheel zoom.
  const yaw0 = await ev(() => window.aura.cam.yaw);
  await page.mouse.move(640, 300); await page.mouse.down(); await page.mouse.move(840, 330, { steps: 8 }); await page.mouse.up();
  await page.waitForTimeout(1500);
  const yaw1 = await ev(() => window.aura.cam.yaw);
  check('drag orbits camera', Math.abs(yaw1 - yaw0) > 0.3, `yaw ${yaw0.toFixed(2)} → ${yaw1.toFixed(2)}`);
  const d0 = await ev(() => window.aura.cam.dist);
  await page.mouse.wheel(0, -600); await page.waitForTimeout(1500);
  const d1 = await ev(() => window.aura.cam.dist);
  check('wheel zooms in', d1 < d0 - 1, `dist ${d0.toFixed(2)} → ${d1.toFixed(2)}`);
  await page.mouse.wheel(0, 5000); await page.waitForTimeout(1500);
  const d2 = await ev(() => window.aura.cam.dist);
  check('zoom clamps at 12 m', d2 <= 12.01, `dist ${d2.toFixed(2)}`);
  await page.mouse.dblclick(640, 380); await page.waitForTimeout(1500);
  check('double-click recenters', Math.abs((await ev(() => window.aura.cam.dist)) - 5.5) < 0.6);

  // Portrait framing.
  await page.keyboard.press('2'); await page.waitForTimeout(2500);
  await shot('11-portrait');
  await page.keyboard.press('1'); await page.waitForTimeout(1000);

  // Feed.
  await ev(() => { window.aura.needs.state.hunger = 60; });
  await page.click('#dock button[data-cmd=feed]');
  const ate = await waitFor(() => window.aura.behavior.currentName === 'mode:eat', 40000);
  await shot('12-eating');
  const fed = await waitFor(() => window.aura.memory.count('feed') >= 1, 30000);
  const hunger = await ev(() => window.aura.needs.state.hunger);
  check('Feed: fruit drops, she catches and eats it, hunger drops', ate && fed && hunger < 40, `hunger now ${hunger.toFixed(0)}`);

  // Dance.
  await page.keyboard.press('Escape');
  await ev(() => window.aura.commands.dance('spin'));
  await page.waitForTimeout(2500);
  await shot('13-dance');
  check('Dance runs', await ev(() => window.aura.behavior.currentName === 'mode:dance'));
  await waitFor(() => !window.aura.behavior.busy, 20000);
  // Dance declined when tired.
  await ev(() => { window.aura.needs.state.energy = 10; });
  await ev(() => window.aura.commands.dance('spin'));
  await page.waitForTimeout(600);
  check('Dance declined at low energy', (await toasts()).some((t) => t.includes('too tired')) && (await ev(() => window.aura.behavior.currentName)) !== 'mode:dance');
  await ev(() => { window.aura.needs.state.energy = 80; });

  // Play: shell game.
  await waitFor(() => !window.aura.behavior.busy, 10000);
  await page.click('#dock button[data-cmd=play]');
  const choosing = await waitFor(() => window.aura.commands.shellGame.choosing, 60000);
  await shot('14-shell-game');
  // Click a shell on screen (through the real picker).
  const clicked = await ev(() => {
    const s = window.aura.commands.shellGame.shells[1];
    const v = s.position.clone(); v.y += 0.05; v.project(window.aura.cam.camera);
    return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight };
  });
  await page.mouse.click(clicked.x, clicked.y);
  const played = await waitFor(() => window.aura.memory.count('play') >= 1, 15000);
  check('Play: shuffle, click a shell, result recorded', choosing && played, (await ev(() => window.aura.memory.data.interactions.filter((i) => i.type === 'play').map((i) => i.detail).join(','))));

  // Gift a pearl by clicking it.
  await waitFor(() => !window.aura.behavior.busy, 10000);
  await ev(() => { const p = window.aura.world.landmarks.pearls[3]; window.aura.aura.position.set(p.home.x + 1.5, p.home.y + 1, p.home.z + 1.5); window.aura.cam.recenter(); });
  await page.waitForTimeout(2500);
  const pp = await ev(() => { const v = window.aura.world.landmarks.pearls[3].mesh.position.clone().project(window.aura.cam.camera); return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight, z: v.z }; });
  await page.mouse.move(pp.x, pp.y); await page.waitForTimeout(800);
  const tip = await ev(() => document.querySelector('#tooltip').textContent);
  await page.mouse.click(pp.x, pp.y);
  const gifted = await waitFor(() => window.aura.memory.data.giftedPearls.includes('pearl-4'), 20000);
  check('Gift: hover shows label, click gives pearl, memory updated', tip.includes('Pearl') && gifted, `tooltip "${tip}"`);

  // Explore treasure gated by trust.
  await waitFor(() => !window.aura.behavior.busy, 15000);
  await ev(() => window.aura.commands.explore('treasure'));
  await page.waitForTimeout(500);
  check('Treasure gated by trust', (await toasts()).some((t) => t.includes('treasure yet')));
  // Explore coral garden via the menu.
  await page.click('#dock button[data-cmd=explore]');
  await page.click('#explore-menu button:has-text("Coral Garden")');
  const arrived = await waitFor(() => window.aura.behavior.currentName === 'gesture:scan', 60000);
  await page.waitForTimeout(800);
  await shot('15-coral');
  check('Explore: swims to Coral Garden and looks around', arrived, await ev(() => document.querySelector('#area-label').textContent));

  // Click the seabed to send her somewhere.
  await waitFor(() => !window.aura.behavior.busy, 10000);
  const before = await ev(() => window.aura.aura.position.clone());
  await page.mouse.click(330, 560);
  await page.waitForTimeout(3000);
  const moved = await ev((b) => window.aura.aura.position.distanceTo(b), before);
  check('Click seabed: she swims there', moved > 0.5, `moved ${moved.toFixed(2)} m`);

  // Rest.
  await page.click('#dock button[data-cmd=rest]');
  const resting = await waitFor(() => window.aura.behavior.currentName === 'rest', 90000);
  await page.waitForTimeout(3000);
  await shot('16-rest');
  const e0 = await ev(() => window.aura.needs.state.energy);
  await ev(() => { window.aura.needs.state.energy = 50; window.aura.needs.timeScale = 10; });
  await page.waitForTimeout(3000);
  const e1 = await ev(() => window.aura.needs.state.energy);
  await ev(() => { window.aura.needs.timeScale = 1; });
  check('Rest: reaches clam bed, energy recovers', resting && e1 > 50, `energy 50 → ${e1.toFixed(1)}`);
  await page.keyboard.press('7'); await page.waitForTimeout(2500); // hero low (lying)
  await page.keyboard.press('6'); await page.waitForTimeout(2500);
  await shot('17-rest-chamber');

  // Talk fallback.
  await page.keyboard.press('Escape');
  await page.keyboard.press('t');
  await page.fill('#chat-input', 'Hi Aura, my name is Sam');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(500);
  check('Talk: text box opens; honest "not connected" notice, no invented reply', (await toasts()).some((t) => t.includes("can't reply yet")));
  await page.keyboard.press('Escape');

  // Wide shots.
  await page.keyboard.press('3'); await page.waitForTimeout(3000);
  await shot('18-sanctuary-wide');
  await page.keyboard.press('1');
  await ev(() => { const a = window.aura.world.area('palace'); window.aura.aura.position.copy(a.point); window.aura.cam.recenter(); });
  await page.waitForTimeout(3000);
  await page.keyboard.press('4'); await page.waitForTimeout(2500);
  await shot('19-palace-side');

  // Memory panel.
  await page.keyboard.press('m'); await page.waitForTimeout(400);
  await shot('20-memory-panel');
  const memText = await ev(() => document.querySelector('#memory-body').innerText);
  check('Memory panel shows counts', /Feedings\s*1/.test(memText) && /Pearls given\s*1/.test(memText));
  await page.keyboard.press('m');
  await page.keyboard.press(',');
  await page.waitForTimeout(300);
  await shot('21-settings');
  await page.keyboard.press(',');

  // Persistence across reload.
  await ev(() => { window.aura.needs.save(); });
  await page.reload();
  await page.waitForTimeout(3000);
  await page.click('#btn-enter');
  await page.waitForTimeout(1500);
  const visits = await ev(() => window.aura.memory.data.visits);
  const tw = (await toasts()).join(' | ');
  const onShelf = await ev(() => { const p = window.aura.world.landmarks.pearls[3]; return p.mesh.position.distanceTo(p.home) > 5; });
  check('Reload: visit count, welcome-back summary, gifted pearl kept on shelf', visits === 2 && tw.includes('Welcome back') && tw.includes('fed her') && onShelf, tw);

  // Clear memory.
  page.once('dialog', (d) => d.accept());
  await page.keyboard.press('m');
  await page.click('#btn-clear-memory');
  await page.waitForTimeout(500);
  check('Clear memory wipes everything', await ev(() => window.aura.memory.data.giftedPearls.length === 0 && window.aura.memory.count('feed') === 0));

  check('No page errors', errors.length === 0, errors.slice(0, 5).join(' / '));
  console.log(results.join('\n'));
  await browser.close();
})();
