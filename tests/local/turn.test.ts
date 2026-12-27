import { describe, expect, it, vi } from "vitest";
import { hasTurn, mintTurn, monthOf, monthlyLimit, readIce, setAside } from "../../realtime-relay/src/turn";

const env = { TURN_KEY_ID: "key", TURN_KEY_API_TOKEN: "token" };
const turn = { urls: ["turn:turn.example:3478?transport=udp", "turn:turn.example:53?transport=udp", "turns:turn.example:443?transport=tcp"], username: "u", credential: "c" };
const usable = { ...turn, urls: [turn.urls[0], turn.urls[2]] };

describe("the detour for voices", () => {
  it("needs both secrets", () => {
    expect([hasTurn({}), hasTurn({ TURN_KEY_ID: "x" }), hasTurn(env)]).toEqual([false, false, true]);
  });

  it("reads one server or a list, and leaves out what is no use to a browser", () => {
    expect(readIce({ iceServers: turn })).toEqual([usable]);
    expect(readIce({ iceServers: [{ urls: ["stun:stun.example:3478"] }, turn] })).toEqual([usable]);
    expect(readIce({ iceServers: { ...turn, urls: "turn:turn.example:3478" } })).toEqual([{ ...turn, urls: ["turn:turn.example:3478"] }]);
    for (const junk of [null, {}, { iceServers: null }, { iceServers: [{ urls: "turn:x" }] }, { iceServers: "no" }]) expect(readIce(junk)).toEqual([]);
  });

  it("asks Cloudflare for one hour, with the token, and says no when Cloudflare does", async () => {
    const call = vi.fn(async (_url: string, _init: RequestInit) => Response.json({ iceServers: turn }, { status: 201 }));
    expect(await mintTurn(env, call as unknown as typeof fetch)).toEqual([usable]);
    const [url, init] = call.mock.calls[0];
    expect(url).toBe("https://rtc.live.cloudflare.com/v1/turn/keys/key/credentials/generate-ice-servers");
    expect(init).toMatchObject({ method: "POST", headers: { authorization: "Bearer token" }, body: '{"ttl":3600}' });
    for (const answer of [new Response("no", { status: 401 }), Response.json({}), Response.json({ iceServers: [] })]) {
      await expect(mintTurn(env, (async () => answer) as unknown as typeof fetch)).rejects.toThrow();
    }
  });

  it("sets aside more than a room can use, and stops far below the free 1,000 GB", () => {
    // Eight people join one after the other: everybody hears seven others for 70 minutes at 50 kbps
    const room = [1, 2, 3, 4, 5, 6, 7].reduce((sum, others) => sum + setAside(others), 0);
    expect(room).toBeGreaterThanOrEqual((8 * 7 * 50_000 * 70 * 60) / 8);
    expect(monthlyLimit({})).toBe(500e9);
    expect(monthlyLimit({ TURN_MONTHLY_GB: "20" })).toBe(20e9);
    // A typo must never mean "no limit"
    for (const bad of ["lots", "-5", ""]) expect(monthlyLimit({ TURN_MONTHLY_GB: bad })).toBe(0);
    expect([monthOf(Date.UTC(2026, 11, 31, 23, 59)), monthOf(Date.UTC(2027, 0, 1))]).toEqual(["2026-12", "2027-01"]);
  });
});
