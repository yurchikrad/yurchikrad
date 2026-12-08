/**
 * Hunger, energy, happiness and trust (docs/05). Values are 0..100.
 * Hunger: 100 = starving. Trust only ever goes up.
 */
export interface NeedsState {
  hunger: number;
  energy: number;
  happiness: number;
  trust: number;
  savedAt: number;
}

const KEY = 'aura.needs.v1';
const clamp = (v: number) => Math.max(0, Math.min(100, v));
const OFFLINE_CAP_S = 8 * 3600;

export class Needs {
  state: NeedsState;
  /** QA control: speeds up time for the needs simulation only. */
  timeScale = 1;
  resting = false;
  /** 1 = normal, 2 = dancing or playing. */
  activity = 1;
  private sinceSave = 0;
  private listeners: ((s: NeedsState) => void)[] = [];
  /** Seconds that passed while the app was closed (capped), for the welcome message. */
  offlineSeconds = 0;

  constructor(private storage: Storage = localStorage) {
    const saved = this.read();
    if (saved) {
      this.state = saved;
      const elapsed = Math.min(OFFLINE_CAP_S, Math.max(0, (Date.now() - saved.savedAt) / 1000));
      this.offlineSeconds = elapsed;
      // While you were away: she got hungrier (never past 85), rested, and drifted toward calm.
      if (saved.hunger < 85) this.state.hunger = Math.min(85, saved.hunger + elapsed / 90);
      this.state.energy = Math.max(saved.energy, clamp(saved.energy + elapsed / 12));
      this.state.happiness += (50 - saved.happiness) * Math.min(1, elapsed / 3600);
    } else {
      this.state = { hunger: 35, energy: 80, happiness: 55, trust: 10, savedAt: Date.now() };
    }
  }

  private read(): NeedsState | null {
    try {
      const raw = this.storage.getItem(KEY);
      if (!raw) return null;
      const s = JSON.parse(raw);
      if (['hunger', 'energy', 'happiness', 'trust', 'savedAt'].every((k) => typeof s[k] === 'number')) return s;
    } catch { /* corrupted: start fresh */ }
    return null;
  }

  onChange(fn: (s: NeedsState) => void) {
    this.listeners.push(fn);
    fn(this.state);
  }

  private emit() {
    for (const l of this.listeners) l(this.state);
  }

  tick(dtReal: number) {
    const dt = dtReal * this.timeScale;
    const s = this.state;
    s.hunger = clamp(s.hunger + dt / 90);
    if (this.resting) s.energy = clamp(s.energy + (dt / 5) * 2);
    else s.energy = clamp(s.energy - (dt / 60) * this.activity);
    s.happiness += Math.sign(50 - s.happiness) * Math.min(Math.abs(50 - s.happiness), dt / 120);
    if (s.hunger > 80) s.happiness = clamp(s.happiness - dt / 60);
    this.sinceSave += dtReal;
    if (this.sinceSave > 5) this.save();
    this.emit();
  }

  feed(amount = 30) { this.state.hunger = clamp(this.state.hunger - amount); this.state.happiness = clamp(this.state.happiness + 4); this.emit(); this.save(); }
  spendEnergy(n: number) { this.state.energy = clamp(this.state.energy - n); this.emit(); }
  cheer(n: number) { this.state.happiness = clamp(this.state.happiness + n); this.emit(); }
  gainTrust(n: number) { this.state.trust = clamp(this.state.trust + Math.max(0, n)); this.emit(); this.save(); }

  save() {
    this.sinceSave = 0;
    this.state.savedAt = Date.now();
    try { this.storage.setItem(KEY, JSON.stringify(this.state)); } catch { /* storage full or blocked */ }
  }

  reset() {
    this.storage.removeItem(KEY);
    this.state = { hunger: 35, energy: 80, happiness: 55, trust: 10, savedAt: Date.now() };
    this.emit();
  }
}
