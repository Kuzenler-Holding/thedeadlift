import { DurableObject } from "cloudflare:workers";
import { SEAT_PER_HOUR } from "./turn";

const HOUR_MS = 60 * 60 * 1000;
const FORGET_MS = 62 * 24 * HOUR_MS;

/** One per calendar month. Everything that may ever be sent through TURN is written down here first. */
export class TurnBudgetDO extends DurableObject {
  /** Sets `bytes` aside. False = the month is used up, or this seat asked too often: no credentials. */
  async take(seat: string, bytes: number, limit: number): Promise<boolean> {
    const now = Date.now();
    const [spent = 0, last] = await Promise.all([
      this.ctx.storage.get<number>("spent"),
      this.ctx.storage.get<number[]>(`seat:${seat}`),
    ]);
    const recent = (last ?? []).filter((t) => now - t < HOUR_MS);
    if (spent + bytes > limit || recent.length >= SEAT_PER_HOUR) return false;
    if (!spent) await this.ctx.storage.setAlarm(now + FORGET_MS);
    await this.ctx.storage.put({ spent: spent + bytes, [`seat:${seat}`]: [...recent, now] });
    return true;
  }

  async spent(): Promise<number> {
    return (await this.ctx.storage.get<number>("spent")) ?? 0;
  }

  async alarm(): Promise<void> {
    await this.ctx.storage.deleteAll();
  }
}
