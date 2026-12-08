/**
 * Persistent memory (docs/05). M2 keeps it in localStorage; M3 adds the
 * server-side store so memory follows the user across devices. The shape
 * stays the same so the backend can take this over.
 */
export type InteractionType = 'feed' | 'gift' | 'play' | 'dance' | 'rest' | 'explore' | 'wave' | 'visit';

export interface MemoryData {
  version: 1;
  createdAt: number;
  visits: number;
  lastVisitAt: number;
  /** Facts about the user (name, preferences). Written by the LLM `remember` tool from M3. */
  facts: Record<string, { value: string; updatedAt: number; source: string }>;
  /** LLM-written session summaries (M3). Empty until then. */
  episodes: { at: number; summary: string }[];
  interactions: { type: InteractionType; at: number; detail?: string }[];
  giftedPearls: string[];
}

const KEY = 'aura.memory.v1';
const MAX_INTERACTIONS = 500;

export class MemoryStore {
  data: MemoryData;
  /** Snapshot of the previous visit, taken before this session starts writing. */
  previousVisitAt: number | null;
  /** True when the previous visit was on a different calendar day. */
  isNewDay: boolean;

  constructor(private storage: Storage = localStorage) {
    this.data = this.read() ?? this.fresh();
    this.previousVisitAt = this.data.visits > 0 ? this.data.lastVisitAt : null;
    this.isNewDay = this.previousVisitAt === null || new Date(this.previousVisitAt).toDateString() !== new Date().toDateString();
    this.data.visits += 1;
    this.data.lastVisitAt = Date.now();
    this.log('visit');
  }

  private fresh(): MemoryData {
    return { version: 1, createdAt: Date.now(), visits: 0, lastVisitAt: Date.now(), facts: {}, episodes: [], interactions: [], giftedPearls: [] };
  }

  private read(): MemoryData | null {
    try {
      const raw = this.storage.getItem(KEY);
      if (!raw) return null;
      const d = JSON.parse(raw);
      if (d?.version === 1 && Array.isArray(d.interactions)) return d;
    } catch { /* corrupted: start fresh */ }
    return null;
  }

  save() {
    try { this.storage.setItem(KEY, JSON.stringify(this.data)); } catch { /* storage full or blocked */ }
  }

  log(type: InteractionType, detail?: string) {
    this.data.interactions.push({ type, at: Date.now(), detail });
    if (this.data.interactions.length > MAX_INTERACTIONS) this.data.interactions.splice(0, this.data.interactions.length - MAX_INTERACTIONS);
    this.data.lastVisitAt = Date.now();
    this.save();
  }

  setFact(key: string, value: string, source: string) {
    this.data.facts[key] = { value, updatedAt: Date.now(), source };
    this.save();
  }

  giftPearl(id: string) {
    if (!this.data.giftedPearls.includes(id)) this.data.giftedPearls.push(id);
    this.log('gift', id);
  }

  count(type: InteractionType, since = 0) {
    return this.data.interactions.filter((i) => i.type === type && i.at >= since).length;
  }

  /** Interaction counts from the previous visit, for the welcome-back line. */
  lastVisitSummary(): Partial<Record<InteractionType, number>> {
    const visits = this.data.interactions.filter((i) => i.type === 'visit');
    if (visits.length < 2) return {};
    const start = visits[visits.length - 2].at, end = visits[visits.length - 1].at;
    const out: Partial<Record<InteractionType, number>> = {};
    for (const i of this.data.interactions) if (i.at >= start && i.at < end && i.type !== 'visit') out[i.type] = (out[i.type] ?? 0) + 1;
    return out;
  }

  clear() {
    this.storage.removeItem(KEY);
    this.data = this.fresh();
    this.data.visits = 1;
    this.save();
  }
}
