import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { World } from './world/world';
import { AuraCharacter } from './aura/character';
import { Behavior, face } from './aura/behavior';
import { Commands, TRUST_FOR_TREASURE } from './aura/commands';
import { ThirdPersonCamera } from './camera/thirdPerson';
import { Picker } from './picking';
import { Needs } from './sim/needs';
import { MemoryStore } from './sim/memory';
import { Hud } from './ui/hud';

const quality: 'high' | 'low' = (localStorage.getItem('aura.quality') as 'high' | 'low') ?? (matchMedia('(max-width: 800px)').matches ? 'low' : 'high');

// ── Renderer ────────────────────────────────────────────────────────────────
const canvas = document.querySelector<HTMLCanvasElement>('#scene')!;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: quality === 'high', powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, quality === 'high' ? 2 : 1));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = quality === 'high';
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.05, 600);

// ── World and Aura ──────────────────────────────────────────────────────────
const world = new World(scene, quality);
const aura = new AuraCharacter();
aura.colliders = world.colliders;
aura.position.copy(world.area('sanctuary').point);
aura.yaw = Math.PI * 0.9;
scene.add(aura.root);
aura.attachHairTo(scene);

const needs = new Needs();
const memory = new MemoryStore();
const behavior = new Behavior(aura);

const cam = new ThirdPersonCamera(camera, canvas, {
  focus: (out) => aura.focusPoint(out),
  heading: () => aura.yaw,
  speed: () => aura.velocity.length(),
});
cam.blockers = world.cameraBlockers;
cam.recenter();
const places = { sanctuary: new THREE.Vector3(0, 6, -12), rest: world.landmarks.restPoint.clone().add(new THREE.Vector3(0, 0.4, 0)), restYaw: world.landmarks.clamBed.rotation.y };

// ── HUD and commands ────────────────────────────────────────────────────────
let hud!: Hud;
const ui = { toast: (t: string) => hud.toast(t), caption: (t: string, s?: number) => hud.caption(t, s) };
const commands = new Commands(aura, behavior, world, needs, memory, ui, () => camera.position, cam);

hud = new Hud(
  {
    talk: (text) => {
      // No conversation backend until M3: say so instead of inventing a reply.
      behavior.run([face(aura, () => camera.position, 1.2)]);
      hud.caption(`You: “${text}”`, 3);
      hud.toast("Aura can't reply yet: conversation (speech-to-text → LLM → text-to-speech) arrives in M3. Your message wasn't sent anywhere.", 6);
    },
    feed: () => commands.feed(),
    play: () => commands.play(),
    explore: (id) => commands.explore(id),
    rest: () => commands.rest(),
    stop: () => { commands.stop(); cam.recenter(); hud.markPreset('follow'); },
    preset: (id) => cam.preset(id, places),
    quality: (q) => { localStorage.setItem('aura.quality', q); location.reload(); },
    timeScale: (s) => { needs.timeScale = s; },
    clearMemory: () => {
      memory.clear();
      needs.reset();
      for (const p of world.landmarks.pearls) { scene.attach(p.mesh); p.mesh.position.copy(p.home); }
      hud.renderMemory();
      hud.toast('Memory cleared. Aura will meet you as if for the first time.');
    },
    canExplore: (id) => id === 'treasure' && needs.state.trust < TRUST_FOR_TREASURE
      ? { ok: false, note: `trust ${Math.round(needs.state.trust)}/${TRUST_FOR_TREASURE}` }
      : { ok: true },
  },
  world.areas,
  memory,
  quality,
);
needs.onChange((s) => {
  hud.setNeeds(s);
  aura.happiness = s.happiness;
  aura.energy = s.energy;
  aura.speedMul = s.hunger > 70 ? 0.6 : 1;
});

// ── Clickable objects ───────────────────────────────────────────────────────
const picker = new Picker(camera, canvas, scene, document.querySelector('#tooltip')!);
picker.ground = world.terrain;
picker.onGround = (p) => commands.swimToPoint(p);
picker.add({ id: 'aura', object: aura.root, label: () => 'Aura', onClick: () => commands.touchAura(), ringRadius: 0.9 });
const lm = world.landmarks;
const gifted = new Set(memory.data.giftedPearls);
let shelfIndex = 0;
for (const p of lm.pearls) {
  if (gifted.has(p.id)) p.mesh.position.copy(lm.shelfSlots[shelfIndex++ % lm.shelfSlots.length]);
  picker.add({
    id: p.id,
    object: p.mesh,
    label: () => 'Pearl · give to Aura',
    enabled: () => !memory.data.giftedPearls.includes(p.id) && p.mesh.parent !== aura.rightHand && !behavior.currentName.startsWith('receive'),
    onClick: () => commands.giftPearl(p, lm.shelfSlots[shelfIndex++ % lm.shelfSlots.length]),
    ringRadius: 0.25,
  });
}
lm.chests.forEach((c, i) => picker.add({
  id: `chest-${i}`, object: c.group, ringRadius: 1,
  label: () => (needs.state.trust < TRUST_FOR_TREASURE ? 'Treasure chest (locked)' : c.target > 0.5 ? 'Close chest' : 'Open chest'),
  onClick: () => commands.openChest(i),
}));
picker.add({ id: 'clam-bed', object: lm.clamBed, label: () => 'Clam bed · Rest', onClick: () => commands.rest(), ringRadius: 2.2 });
commands.shellGame.shells.forEach((s, i) => picker.add({
  id: `shell-${i}`, object: s, label: () => 'Is the pearl here?', ringRadius: 0.3,
  enabled: () => commands.shellGame.choosing,
  onClick: () => commands.shellGame.pick(i),
}));
cam.onTap = (e) => picker.click(e);
cam.onDoubleTap = () => { cam.recenter(); hud.markPreset('follow'); };

// ── Post-processing ─────────────────────────────────────────────────────────
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.55, 0.55, 0.82);
bloom.enabled = quality === 'high';
composer.addPass(bloom);
composer.addPass(new OutputPass());

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  composer.setSize(innerWidth, innerHeight);
});

// ── Welcome (from stored data only) ─────────────────────────────────────────
hud.onEnter(() => {
  if (memory.previousVisitAt === null) {
    hud.toast('Aura notices you for the first time. Feed her, play, or give her a pearl to build trust.', 7);
  } else {
    const s = memory.lastVisitSummary();
    const bits = [
      s.feed && `fed her ${s.feed}×`, s.gift && `gave ${s.gift} pearl${s.gift > 1 ? 's' : ''}`,
      s.play && `played ${s.play}×`, s.explore && `explored ${s.explore}×`, s.dance && `saw ${s.dance} dance${s.dance > 1 ? 's' : ''}`,
    ].filter(Boolean);
    hud.toast(`Welcome back: visit #${memory.data.visits}.${bits.length ? ` Last time you ${bits.join(', ')}.` : ''}`, 7);
  }
  if (memory.isNewDay && memory.previousVisitAt !== null) {
    needs.gainTrust(2);
    hud.toast('Aura is glad you came back (+2 trust).', 5);
  }
  setTimeout(() => commands.wave(), 600);
});
addEventListener('beforeunload', () => { needs.save(); memory.save(); });

// ── Loop ────────────────────────────────────────────────────────────────────
// ?qa=1 allows bigger steps so software-rendered test browsers keep real-time pace.
const MAX_DT = new URLSearchParams(location.search).has('qa') ? 0.25 : 1 / 20;
const timer = new THREE.Timer();
timer.connect(document);
let t = 0;
const activityLabel: Record<string, string> = {
  swim: 'Swimming', 'mode:eat': 'Eating', rest: 'Resting', 'mode:dance': 'Dancing', game: 'Playing', 'start-game': 'Playing',
  'gesture:wave': 'Waving', 'gesture:scan': 'Exploring', receive: 'Receiving a gift', 'gesture:hold': 'Admiring a pearl',
  'gesture:shake': 'Declining', face: 'Listening',
};
function frame(now: number) {
  timer.update(now);
  const dt = Math.min(timer.getDelta(), MAX_DT);
  t += dt;
  behavior.update(dt);
  commands.update(dt);
  aura.update(dt, camera.position);
  needs.tick(dt);
  world.update(dt, t);
  world.focusShadow(aura.position);
  cam.update(dt);
  picker.update(dt);
  hud.setActivity(activityLabel[behavior.currentName] ?? (behavior.busy ? 'Busy' : aura.mode === 'rest' ? 'Resting' : 'Idle'));
  hud.setArea(world.areaAt(aura.position)?.label ?? null);
  if (bloom.enabled) composer.render(); else renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Debug/QA handle (used by automated checks).
Object.assign(window, { aura: { aura, needs, memory, commands, cam, world, behavior } });
