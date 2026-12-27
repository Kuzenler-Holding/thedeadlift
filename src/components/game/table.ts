import type { Plate } from "@/game/types";
import { plateLayout, type DishState, type PlateLayout } from "./food";

/**
 * Which plate lies where on the slab, and who is eating from it. The server only knows plates by
 * number; here every number gets a spot, so a hand can go to it and a tap can mean it.
 */

export interface Hungry {
  id: string;
  x: number;
  y: number;
  isSelf: boolean;
}

export interface Served {
  id: number;
  x: number;
  y: number;
  dish: number;
  state: DishState;
  secret: "FAKE" | "ROTTEN" | null;
}

export interface Table {
  layout: PlateLayout;
  /** Back row first. */
  served: Served[];
  /** Plates this player spoiled with their own dead hands. */
  mine: Set<number>;
  /** 1 = coming down, nobody can tell yet what is left on it. 0 = in plain sight. */
  veil: number;
  /** Lays out `n` plates nobody has seen the inside of. */
  blank(n: number): void;
  /** Takes the newest plates from the server; `hungry` is everybody chewing right now. */
  sync(day: number, plates: readonly Plate[], hungry: readonly Hungry[]): void;
  plateOf(personId: string): Served | null;
  /** The full plate this person would naturally reach for. */
  nearestFull(x: number, y: number): Served | null;
  full(): number;
  clear(): void;
}

const gap = (p: { x: number; y: number }, x: number, y: number) => Math.hypot(p.x - x, p.y - y);

export function newTable(): Table {
  let key = "";
  /** Plate number at every spot. Dishes stay with the spot, so a swap is never seen. */
  let idAt: number[] = [];
  let dishAt: number[] = [];
  const eaters = new Map<string, number>();

  const t: Table = {
    layout: plateLayout(8),
    served: [],
    mine: new Set(),
    veil: 0,
    blank(n) {
      key = "";
      t.veil = 1;
      eaters.clear();
      t.layout = plateLayout(n);
      t.served = t.layout.spots.map((p, i) => ({ id: -1 - i, x: p.x, y: p.y, dish: i, state: "GONE", secret: null }));
    },
    sync(day, plates, hungry) {
      const now = `${day}:${plates.length}`;
      const fresh = now !== key;
      if (fresh) {
        key = now;
        t.layout = plateLayout(plates.length);
        idAt = plates.map((p) => p.id);
        dishAt = plates.map((p) => p.dish);
        eaters.clear();
      }
      const byId = new Map(plates.map((p) => [p.id, p]));
      const was = new Map(t.served.map((s) => [s.id, s.state]));
      for (const [who, id] of eaters)
        if (byId.get(id)?.state !== "BEING_EATEN" || !hungry.some((h) => h.id === who)) eaters.delete(who);

      const taken = new Set(eaters.values());
      const waiting = hungry.filter((h) => !eaters.has(h.id));
      idAt.forEach((id, slot) => {
        if (byId.get(id)?.state !== "BEING_EATEN" || taken.has(id) || !waiting.length) return;
        const spot = t.layout.spots[slot];
        waiting.sort((a, b) => gap(spot, a.x, a.y) - gap(spot, b.x, b.y));
        const who = waiting.shift()!;
        eaters.set(who.id, id);
        if (who.isSelf || fresh || was.get(id) !== "FULL") return;
        // Hands take what is in front of them: trade places with a nearer full plate nobody has marked
        const plain = (n: number) => !byId.get(n)?.fake && !byId.get(n)?.rotten;
        if (!plain(id)) return;
        let best = slot;
        for (let i = 0; i < idAt.length; i++) {
          if (byId.get(idAt[i])?.state !== "FULL" || !plain(idAt[i])) continue;
          if (gap(t.layout.spots[i], who.x, who.y) < gap(t.layout.spots[best], who.x, who.y)) best = i;
        }
        idAt[slot] = idAt[best];
        idAt[best] = id;
      });

      t.served = idAt.map((id, slot) => {
        const p = byId.get(id);
        const state: DishState = p?.state === "FULL" ? "FULL" : p?.state === "BEING_EATEN" ? "TAKEN" : "GONE";
        return {
          id, x: t.layout.spots[slot].x, y: t.layout.spots[slot].y, dish: dishAt[slot], state,
          secret: state !== "FULL" ? null : p?.rotten ? "ROTTEN" : p?.fake ? "FAKE" : null,
        };
      });
    },
    plateOf(who) {
      const id = eaters.get(who);
      return id === undefined ? null : (t.served.find((s) => s.id === id) ?? null);
    },
    nearestFull(x, y) {
      let best: Served | null = null;
      for (const s of t.served) if (s.state === "FULL" && (!best || gap(s, x, y) < gap(best, x, y))) best = s;
      return best;
    },
    full: () => t.served.reduce((n, s) => n + (s.state === "FULL" ? 1 : 0), 0),
    clear() {
      t.mine.clear();
      key = "";
      t.served = [];
      eaters.clear();
    },
  };
  return t;
}
