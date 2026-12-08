import { icons } from './icons';
import type { NeedsState } from '../sim/needs';
import type { MemoryStore } from '../sim/memory';
import type { Area } from '../world/world';
import type { PresetId } from '../camera/thirdPerson';

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector(sel) as T;

export interface HudHandlers {
  talk(text: string): void;
  feed(): void;
  play(): void;
  explore(id: Area['id']): void;
  rest(): void;
  stop(): void;
  preset(id: PresetId): void;
  quality(q: 'high' | 'low'): void;
  timeScale(s: number): void;
  clearMemory(): void;
  canExplore(id: Area['id']): { ok: boolean; note?: string };
}

const PRESETS: [PresetId, string][] = [
  ['follow', 'Follow'], ['portrait', 'Portrait'], ['sanctuary_wide', 'Sanctuary wide'], ['swim_side', 'Swim side'],
  ['feeding_top', 'Feeding top'], ['rest_chamber', 'Rest chamber'], ['hero_low', 'Hero low'],
];

export class Hud {
  private captionTimer = 0;
  private areaTimer = 0;
  private lastArea = '';

  constructor(private h: HudHandlers, private areas: Area[], private memory: MemoryStore, quality: 'high' | 'low') {
    document.querySelectorAll<HTMLButtonElement>('#dock button').forEach((b) => {
      b.querySelector('.ic')!.innerHTML = icons[b.dataset.cmd as keyof typeof icons];
      b.addEventListener('click', () => this.command(b.dataset.cmd!));
    });
    $('#btn-settings').innerHTML = icons.settings;
    $('#btn-memory').innerHTML = icons.memory;
    document.querySelectorAll<HTMLButtonElement>('.panel .close').forEach((b) => {
      b.innerHTML = icons.close;
      b.addEventListener('click', () => b.closest('.panel')!.classList.add('hidden'));
    });
    $('#btn-settings').addEventListener('click', () => this.togglePanel('#settings'));
    $('#btn-memory').addEventListener('click', () => this.togglePanel('#memory-panel'));
    $('#btn-stop').addEventListener('click', () => h.stop());
    $('#btn-clear-memory').addEventListener('click', () => {
      if (confirm('Clear everything Aura remembers about you, including her needs and gifted pearls?')) h.clearMemory();
    });

    const presets = $('#presets');
    for (const [id, label] of PRESETS) {
      const b = document.createElement('button');
      b.textContent = label;
      b.dataset.p = id;
      b.addEventListener('click', () => { h.preset(id); this.markPreset(id); });
      presets.append(b);
    }
    this.markPreset('follow');
    document.querySelectorAll<HTMLButtonElement>('#quality button').forEach((b) => {
      b.classList.toggle('on', b.dataset.q === quality);
      b.addEventListener('click', () => h.quality(b.dataset.q as 'high' | 'low'));
    });
    document.querySelectorAll<HTMLButtonElement>('#timescale button').forEach((b) => {
      b.classList.toggle('on', b.dataset.s === '1');
      b.addEventListener('click', () => {
        document.querySelectorAll('#timescale button').forEach((x) => x.classList.remove('on'));
        b.classList.add('on');
        h.timeScale(Number(b.dataset.s));
      });
    });

    $<HTMLFormElement>('#chat').addEventListener('submit', (e) => {
      e.preventDefault();
      const input = $<HTMLInputElement>('#chat-input');
      const text = input.value.trim();
      if (!text) return;
      input.value = '';
      h.talk(text);
    });

    window.addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement).tagName === 'INPUT') {
        if (e.key === 'Escape') this.closeAll();
        return;
      }
      const k = e.key.toLowerCase();
      const map: Record<string, string> = { t: 'talk', f: 'feed', p: 'play', e: 'explore', r: 'rest' };
      if (map[k]) { e.preventDefault(); this.command(map[k]); }
      else if (k === 'escape') { this.closeAll(); h.stop(); }
      else if (k === 'h') document.body.classList.toggle('cinematic');
      else if (k === 'm') this.togglePanel('#memory-panel');
      else if (k === ',') this.togglePanel('#settings');
      else if (/^[1-7]$/.test(k)) { const [id] = PRESETS[Number(k) - 1]; h.preset(id); this.markPreset(id); }
    });
  }

  markPreset(id: PresetId) {
    document.querySelectorAll<HTMLButtonElement>('#presets button').forEach((b) => b.classList.toggle('on', b.dataset.p === id));
  }

  private closeAll() {
    ['#chat', '#explore-menu', '#settings', '#memory-panel'].forEach((s) => $(s).classList.add('hidden'));
    (document.activeElement as HTMLElement | null)?.blur?.();
    document.querySelectorAll('#dock button').forEach((b) => b.classList.remove('active'));
  }

  private togglePanel(sel: string) {
    const el = $(sel);
    const show = el.classList.contains('hidden');
    ['#settings', '#memory-panel'].forEach((s) => $(s).classList.add('hidden'));
    if (show) {
      el.classList.remove('hidden');
      if (sel === '#memory-panel') this.renderMemory();
    }
  }

  private command(cmd: string) {
    const dockBtn = (c: string) => $(`#dock button[data-cmd="${c}"]`);
    if (cmd === 'talk') {
      const chat = $('#chat');
      const show = chat.classList.contains('hidden');
      this.closeAll();
      if (show) { chat.classList.remove('hidden'); dockBtn('talk').classList.add('active'); $<HTMLInputElement>('#chat-input').focus(); }
      return;
    }
    if (cmd === 'explore') {
      const menu = $('#explore-menu');
      const show = menu.classList.contains('hidden');
      this.closeAll();
      if (show) { this.renderExplore(); menu.classList.remove('hidden'); dockBtn('explore').classList.add('active'); }
      return;
    }
    this.closeAll();
    if (cmd === 'feed') this.h.feed();
    if (cmd === 'play') this.h.play();
    if (cmd === 'rest') this.h.rest();
  }

  private renderExplore() {
    const menu = $('#explore-menu');
    menu.innerHTML = '';
    for (const a of this.areas) {
      const b = document.createElement('button');
      const gate = this.h.canExplore(a.id);
      b.innerHTML = `<span>${a.label}</span><small>${gate.ok ? '' : gate.note ?? ''}</small>`;
      b.setAttribute('role', 'menuitem');
      b.addEventListener('click', () => { this.closeAll(); this.h.explore(a.id); });
      menu.append(b);
    }
  }

  renderMemory() {
    const d = this.memory.data;
    const fmt = (t: number) => new Date(t).toLocaleString();
    const counts = (['feed', 'gift', 'play', 'dance', 'rest', 'explore'] as const)
      .map((k) => `<dt>${{ feed: 'Feedings', gift: 'Pearls given', play: 'Games played', dance: 'Dances', rest: 'Rests', explore: 'Explorations' }[k]}</dt><dd>${this.memory.count(k)}</dd>`)
      .join('');
    const facts = Object.entries(d.facts);
    $('#memory-body').innerHTML = `
      <h3>Visits</h3>
      <dl><dt>First met</dt><dd>${fmt(d.createdAt)}</dd><dt>Visits</dt><dd>${d.visits}</dd></dl>
      <h3>Together</h3><dl>${counts}</dl>
      <h3>About you</h3>
      ${facts.length ? `<dl>${facts.map(([k, v]) => `<dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v.value)}</dd>`).join('')}</dl>` : '<p class="empty">Nothing yet. Aura learns your name and preferences through conversation (M3).</p>'}
      <h3>Conversations</h3>
      ${d.episodes.length ? d.episodes.slice(-5).map((e) => `<p>${escapeHtml(e.summary)}</p>`).join('') : '<p class="empty">No conversations yet. Session summaries arrive with M3.</p>'}`;
  }

  setNeeds(s: NeedsState) {
    for (const k of ['hunger', 'energy', 'happiness', 'trust'] as const) {
      const el = document.querySelector<HTMLElement>(`.meter[data-need="${k}"]`)!;
      const v = Math.round(s[k]);
      el.querySelector<HTMLElement>('i')!.style.width = `${v}%`;
      el.querySelector('.val')!.textContent = String(v);
      el.classList.toggle('warn', (k === 'hunger' && v > 70) || (k === 'energy' && v < 20));
    }
  }

  setActivity(text: string) {
    const el = $('#activity');
    if (el.textContent !== text) el.textContent = text;
  }

  toast(text: string, seconds = 4.5) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = text;
    $('#toasts').append(el);
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 450); }, seconds * 1000);
    const all = $('#toasts').children;
    if (all.length > 4) all[0].remove();
  }

  caption(text: string, seconds = 4) {
    const el = $('#caption');
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(this.captionTimer);
    this.captionTimer = window.setTimeout(() => el.classList.remove('show'), seconds * 1000);
  }

  setArea(label: string | null) {
    if (!label || label === this.lastArea) return;
    this.lastArea = label;
    const el = $('#area-label');
    el.textContent = label;
    el.classList.add('show');
    clearTimeout(this.areaTimer);
    this.areaTimer = window.setTimeout(() => el.classList.remove('show'), 3000);
  }

  onEnter(fn: () => void) {
    $('#btn-enter').addEventListener('click', () => { $('#intro').classList.add('gone'); fn(); });
  }
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
