// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { VoiceMesh } from "@/lib/voiceMesh";

/** Every connection a browser makes shows its network address to the other side. */
let connections = 0;
class FakeConnection {
  connectionState = "new";
  signalingState = "stable";
  localDescription = { sdp: "" };
  remoteDescription = null;
  constructor() { connections += 1; }
  addTransceiver() { return { sender: { getParameters: () => ({}), replaceTrack: async () => {} } }; }
  async createOffer() { return { type: "offer", sdp: "" }; }
  async setLocalDescription() {}
  setConfiguration() {}
  close() {}
}
const wait = () => new Promise((ok) => setTimeout(ok, 20));
const others = { t: "vs", say: "1:0", peers: [["p2", "zzz"]], to: ["p2"], mics: ["p2"] };

function enter(room: string) {
  const mesh = new VoiceMesh();
  const sent: { t: string }[] = [];
  mesh.start(room);
  mesh.opened((m) => sent.push(m as { t: string }));
  return { mesh, sent, said: () => sent.map((m) => m.t).join() };
}
async function everybodyCalls(mesh: VoiceMesh) {
  mesh.heard(others);
  mesh.heard({ t: "vi", ice: null, ttl: 3600 });
  mesh.heard({ t: "vx", p: "p2", n: "000", d: { k: "o", g: "g", sdp: "v=0" } });
  await wait();
}

beforeEach(() => {
  connections = 0;
  window.sessionStorage.clear();
  vi.stubGlobal("RTCPeerConnection", FakeConnection);
  vi.stubGlobal("Audio", class { autoplay = false; muted = false; srcObject = null; });
  vi.stubGlobal("navigator", { mediaDevices: { getUserMedia: async () => { throw new Error("refused"); } } });
});
afterEach(() => { vi.unstubAllGlobals(); });

it("nobody hears of us and nothing connects before the microphone is pressed", async () => {
  const { mesh, said } = enter("room1");
  await everybodyCalls(mesh);
  expect(said()).toBe("");
  expect(connections).toBe(0);
  mesh.stop();
});

it("one press joins, and whoever then refuses the microphone still listens", async () => {
  const { mesh, said } = enter("room1");
  mesh.toggle();
  await wait();
  expect(said()).toContain("vh");
  await everybodyCalls(mesh);
  expect(connections).toBeGreaterThan(0);
  mesh.stop();
});

it("a reload in the same room needs no new press, another room does", async () => {
  const first = enter("room1");
  first.mesh.toggle();
  await wait();
  // The page goes away without a goodbye
  const again = enter("room1");
  await wait();
  expect(again.said()).toContain("vh");
  const elsewhere = enter("room2");
  await everybodyCalls(elsewhere.mesh);
  expect(elsewhere.said()).toBe("");
  for (const x of [first, again, elsewhere]) x.mesh.stop();
});

it("leaving the room takes the press back", async () => {
  const { mesh } = enter("room1");
  mesh.toggle();
  await wait();
  mesh.stop();
  const next = enter("room1");
  await everybodyCalls(next.mesh);
  expect(next.said()).toBe("");
  next.mesh.stop();
});
