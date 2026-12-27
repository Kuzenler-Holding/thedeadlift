/**
 * The detour for voices: Cloudflare TURN. With it nobody in a room learns anybody else's IP
 * address, and voices get through strict networks. It is free up to 1,000 GB a month, so what we
 * hand out is counted beforehand and stops well below that (src/budget.ts). No Cloudflare imports in here.
 */
export interface TurnEnv {
  /** Secrets. Without both, browsers connect to each other directly. */
  TURN_KEY_ID?: string;
  TURN_KEY_API_TOKEN?: string;
  /** Stop handing out credentials for the month after this many GB of estimated traffic. */
  TURN_MONTHLY_GB?: string;
  /** Only for tests: a stand-in for Cloudflare. */
  TURN_API?: string;
}

/** Credentials are good for an hour. A browser that stays longer asks again in time. */
export const TURN_TTL_S = 60 * 60;
/** A connection made in the last minute outlives its credentials by up to one TURN lifetime. */
const TAIL_S = 10 * 60;
/** What one voice to one listener costs at the very most, headers and all. Measured: 29 kbps without a pause, 3 when silent. */
const VOICE_BPS = 50_000;
export const SEAT_PER_HOUR = 10;

export const hasTurn = (env: TurnEnv): boolean => Boolean(env.TURN_KEY_ID && env.TURN_KEY_API_TOKEN);

/**
 * Bytes to set aside when somebody joins `others` people: all of them talk to the newcomer without
 * a pause for as long as the credentials last, and the newcomer to them. Cloudflare counts what it
 * sends out, so every voice counts once per listener. Far too high on purpose: real use is nearer a twentieth.
 */
export function setAside(others: number): number {
  return Math.ceil((2 * others * VOICE_BPS * (TURN_TTL_S + TAIL_S)) / 8);
}

export function monthlyLimit(env: TurnEnv): number {
  const gb = Number(env.TURN_MONTHLY_GB ?? 500);
  return (Number.isFinite(gb) ? Math.max(0, gb) : 0) * 1e9;
}

export const monthOf = (now: number): string => new Date(now).toISOString().slice(0, 7);

export interface IceServer {
  urls: string[];
  username: string;
  credential: string;
}

/** Cloudflare may answer with one server or a list. Browsers block port 53, so those addresses only cost time. */
export function readIce(body: unknown): IceServer[] {
  const raw = (body as { iceServers?: unknown } | null)?.iceServers;
  return [raw].flat().flatMap((x) => {
    const s = x as { urls?: string | string[]; username?: unknown; credential?: unknown } | null | undefined;
    if (!s?.urls || typeof s.username !== "string" || typeof s.credential !== "string") return [];
    const urls = [s.urls].flat().filter((u) => /^turns?:/.test(u) && !/:53(\?|$)/.test(u));
    return urls.length ? [{ urls, username: s.username, credential: s.credential }] : [];
  });
}

/** Asks Cloudflare for short-lived credentials. Throws when there are none to be had. */
export async function mintTurn(env: TurnEnv, call: typeof fetch = fetch): Promise<IceServer[]> {
  const base = env.TURN_API || "https://rtc.live.cloudflare.com";
  const res = await call(`${base}/v1/turn/keys/${env.TURN_KEY_ID}/credentials/generate-ice-servers`, {
    method: "POST",
    headers: { authorization: `Bearer ${env.TURN_KEY_API_TOKEN}`, "content-type": "application/json" },
    body: JSON.stringify({ ttl: TURN_TTL_S }),
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw new Error(`Cloudflare said ${res.status}`);
  const ice = readIce(await res.json());
  if (!ice.length) throw new Error("Cloudflare named no servers");
  return ice;
}
