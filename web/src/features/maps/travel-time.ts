import type { UnitType } from "@/api/generated/model";
import { hexKey, neighbours, type Hex, type HexGrid } from "@/features/maps/hex-grid";
import { classOf, stepCost, type HeadingInto, type Rates } from "@/features/maps/movement";
import type { TerrainIndex } from "@/features/maps/terrain";

/**
 * How many turns a unit, or a hex's units together, would take to reach a hex (decision 0056):
 * moving every turn, with no force-march orders, by each turn's own rates (the time of day's march
 * changes them, decision 0053). It's for the player's guidance only: it sets no order.
 */

/** A unit on the way: how it moves, its rates on each turn from now (0: this one), and where its last move left it part of the way into. */
export interface Traveller {
  type: UnitType;
  ratesOn: (turn: number) => Rates;
  carried?: HeadingInto;
}

/** How far ahead it looks, so a tap on the far side of a large map stays quick. */
export const maxEstimatedTurns = 30;

/** Exact up to this many turns; a range beyond (decision 0056). */
export const exactWithin = 4;

/** A count of turns, or why there isn't one: the way is closed, or it's further than it looks. */
export type TravelTime = { kind: "turns"; turns: number } | { kind: "closed" } | { kind: "far" };

// Sums of thirds don't come to exactly 1.
const tolerance = 1e-9;

/**
 * When a step that starts at `time` (in turns from the start of this one) finishes, as the
 * movement rules have it (`reach`): a turn's budget is 1; a hex that takes more than a turn is
 * entered part of the way with what's left of it, and the rest done next turn, by that turn's
 * rates; any other step that doesn't fit waits for the next turn. Infinity if it's closed.
 */
function arrival(time: number, costOn: (turn: number) => number, maxTurns: number): number {
  let turn = Math.floor(time + tolerance);
  let used = Math.max(0, time - turn);
  let left = 1;
  while (turn < maxTurns) {
    const cost = costOn(turn);
    if (!Number.isFinite(cost)) return Infinity;
    if (used + left * cost <= 1 + tolerance) return turn + used + left * cost;
    if (cost > 1 + tolerance) left -= (1 - used) / cost;
    turn += 1;
    used = 0;
  }
  return Infinity;
}

/** A binary heap of hexes by when they're reached. */
class Queue {
  private readonly items: { hex: Hex; time: number }[] = [];

  get size() {
    return this.items.length;
  }

  private timeAt(i: number) {
    return i < this.items.length ? this.items[i].time : Infinity;
  }

  private swap(i: number, j: number) {
    [this.items[i], this.items[j]] = [this.items[j], this.items[i]];
  }

  push(item: { hex: Hex; time: number }) {
    this.items.push(item);
    let i = this.items.length - 1;
    while (i > 0 && this.timeAt((i - 1) >> 1) > this.timeAt(i)) {
      this.swap(i, (i - 1) >> 1);
      i = (i - 1) >> 1;
    }
  }

  /** The soonest; only while there's one. */
  pop() {
    const top = this.items[0];
    const last = this.items.pop();
    if (last && this.items.length > 0) {
      this.items[0] = last;
      let i = 0;
      for (;;) {
        let least = i;
        if (this.timeAt(2 * i + 1) < this.timeAt(least)) least = 2 * i + 1;
        if (this.timeAt(2 * i + 2) < this.timeAt(least)) least = 2 * i + 2;
        if (least === i) break;
        this.swap(i, least);
        i = least;
      }
    }
    return top;
  }
}

/**
 * The fewest turns from `start` to `target` (Dijkstra by the time each hex is reached; reached
 * sooner is never worse, as a unit may always stop): a step costs the most any traveller pays for
 * it, by its rates on the turn it's taken, what it's already done of the hex it's heading into
 * counted off. Units together go at the slowest one's pace, and may stop part of the way into a
 * hex as one unit would (`stackReach` doesn't, but they could go one by one).
 */
export function travelTime(
  grid: HexGrid,
  start: Hex,
  target: Hex,
  travellers: readonly Traveller[],
  terrain: TerrainIndex,
  maxTurns = maxEstimatedTurns,
): TravelTime {
  const startKey = hexKey(start);
  const targetKey = hexKey(target);
  if (!grid.contains(target) || travellers.length === 0) return { kind: "closed" };
  if (startKey === targetKey) return { kind: "turns", turns: 0 };
  const moving = travellers.map((t) => ({ ...t, movementClass: classOf(t.type) }));
  const costOf = (from: Hex, to: Hex) => (turn: number) => {
    let cost = 0;
    for (const t of moving) {
      const step = stepCost(t.ratesOn(turn), terrain, t.movementClass, from, to);
      if (step.closedBecause !== null) return Infinity;
      const already =
        t.carried && hexKey(from) === startKey && hexKey(to) === hexKey(t.carried.hex)
          ? t.carried.progress
          : 0;
      cost = Math.max(cost, step.cost * (1 - already));
    }
    return cost;
  };

  const reached = new Map<string, number>([[startKey, 0]]);
  const queue = new Queue();
  queue.push({ hex: start, time: 0 });
  let tooFar = false;
  while (queue.size > 0) {
    const { hex, time } = queue.pop();
    const key = hexKey(hex);
    if (time > (reached.get(key) ?? Infinity)) continue;
    if (key === targetKey)
      return { kind: "turns", turns: Math.max(1, Math.ceil(time - tolerance)) };
    for (const next of neighbours(hex)) {
      if (!grid.contains(next)) continue;
      const costOn = costOf(hex, next);
      if (!Number.isFinite(costOn(0))) continue;
      const at = arrival(time, costOn, maxTurns);
      if (!Number.isFinite(at)) {
        tooFar = true;
        continue;
      }
      const nextKey = hexKey(next);
      if (at < (reached.get(nextKey) ?? Infinity) - tolerance) {
        reached.set(nextKey, at);
        queue.push({ hex: next, time: at });
      }
    }
  }
  return tooFar &&
    opensOnto(grid, start, target, (from, to) => Number.isFinite(costOf(from, to)(0)))
    ? { kind: "far" }
    : { kind: "closed" };
}

/** Whether any way of open steps leads from `start` to `target`, however long. */
function opensOnto(grid: HexGrid, start: Hex, target: Hex, open: (from: Hex, to: Hex) => boolean) {
  const seen = new Set([hexKey(start)]);
  const queue = [start];
  for (let hex = queue.pop(); hex; hex = queue.pop()) {
    if (hexKey(hex) === hexKey(target)) return true;
    for (const next of neighbours(hex)) {
      if (!grid.contains(next) || seen.has(hexKey(next)) || !open(hex, next)) continue;
      seen.add(hexKey(next));
      queue.push(next);
    }
  }
  return false;
}

/**
 * The turns to tell a player (decision 0056): exactly, up to `exactWithin`; beyond, from moving
 * every turn to a quarter as many again (rounded down), for rests and whatever the way holds.
 */
export function travelRange(turns: number): { low: number; high: number } {
  return turns <= exactWithin
    ? { low: turns, high: turns }
    : { low: turns, high: turns + Math.floor(turns / 4) };
}

const turnsWord = (n: number) => (n === 1 ? "1 turn" : `${String(n)} turns`);

/**
 * How long getting there takes, to follow "Getting there takes": "3 turns, moving every turn",
 * "about 5–6 turns", "more than 30 turns"; null when the way is closed.
 */
export function travelWords(time: TravelTime): string | null {
  switch (time.kind) {
    case "closed":
      return null;
    case "far":
      return `more than ${turnsWord(maxEstimatedTurns)}`;
    case "turns": {
      const { low, high } = travelRange(time.turns);
      return low === high
        ? `${turnsWord(low)}, moving every turn`
        : `about ${String(low)}–${turnsWord(high)}`;
    }
  }
}
