/** One evening on the lift, squeezed into a minute, on the real timeline of the reckoning. */
import { RECKON } from "@/game/rules";
import type { PitAudio } from "@/lib/audio";

export type Thrown = "GLUTTON" | "INNOCENT" | "BAIT" | "NOBODY";
/** [ms, what is happening (Turkish, for the owner), sound] */
export type Cue = [number, string, (a: PitAudio) => void];

export function night(thrown: Thrown): Cue[] {
  const cues: Cue[] = [];
  const at = (ms: number, label: string, f: (a: PitAudio) => void): number => cues.push([ms, label, f]);

  at(0, "ÇUKUR", (a) => a.setPitAir(true));
  at(200, "TABLA GELİYOR", (a) => a.playSlabComing(3500));
  at(3700, "TABLA GELDİ", (a) => a.playSlabClank());
  at(5000, "HERKES YİYOR", (a) => a.startEating("a", { pan: -0.4 }));
  at(5500, "", (a) => a.startEating("b", { pan: 0.35 }));
  at(6700, "", (a) => a.playEat({ pan: -0.4 }));
  at(7300, "", (a) => a.startEating("a", { pan: -0.4 }));
  at(9000, "BİRİ İKİNCİ TABAĞI YEDİ", (a) => a.playSecondPlate({ pan: -0.4 }));
  at(11200, "TABLA GİDİYOR", (a) => a.playSlabLeave());
  at(14000, "KENARDAN İTİLDİ, TUTUNUYOR", (a) => a.playShoveThud({ pan: 0.1 }));
  at(14700, "", (a) => a.playSlabClank({ levels: 1, below: true }));
  at(14060, "", (a) => a.startHang("x", 5000, { pan: 0.15 }));
  at(18200, "ÇEKİP ÇIKARDILAR", (a) => { a.stopHang("x"); a.playPull(false, { pan: 0.15 }); });
  at(20500, "UZAKTA BİRİ DÜŞTÜ. KİM?", (a) => a.playScream());

  at(25000, "YEMİNLER", (a) => { a.setDeck(true); a.playStone(); });
  for (const [ms, pan] of [[25900, -0.5], [26700, 0.4], [27300, 0], [28300, 0.6], [28800, -0.2]]) at(ms, "", (a) => a.playChalk({ pan }));
  const talk = 30000;
  at(talk, "TAHTA DÖNÜYOR", (a) => a.playBoard(3, 2));
  at(talk + 1700, thrown === "NOBODY" ? "TARTI: AĞIR" : "TARTI: EZİLİYOR", (a) => a.playScale(thrown === "NOBODY" ? "HEAVY" : "CRUSHING"));
  at(talk + 1800, "", (a) => a.setLiftStrain(thrown === "NOBODY" ? "HEAVY" : "CRUSHING"));
  for (let i = 0; i < 12; i++) at(talk + 4500 + i * 1000, i ? "" : "TARTIŞMA, SAAT DARALIYOR", (a) => a.setDread(i / 20));
  for (const ms of [5200, 6900, 8100, 10400]) at(talk + ms, "", (a) => a.playRadioStatic());

  const point = 46500;
  for (let i = 0; i < 7; i++) at(point + i * 1000, i ? "" : "PARMAKLAR", (a) => a.setDread(0.62 + i * 0.06));
  [[700, 0.2, -0.5], [1500, 0.4, 0.4], [2100, 0.6, 0.1], [3300, 0.8, -0.3]].forEach(([ms, share, pan]) => at(point + ms, "", (a) => a.playPoint(share, { pan })));
  at(point + 4100, "PARMAK SANA DÖNDÜ", (a) => a.playAccused(1));
  for (let i = 0; i < 5; i++) at(point + 2000 + i * 1000, "", (a) => a.playTick(i === 4));

  const words = point + 7000;
  at(words, "SON SÖZ", (a) => { a.setDread(null); a.setLiftStrain("HOLDS"); a.playLastWords(); a.setLamp(true); });
  for (let i = 0; i < 4; i++) at(words + 1500 + i * 800, "", (a) => a.playHeartbeat());

  const reck = words + 5500;
  at(reck, "", (a) => a.setLamp(false));
  if (thrown === "NOBODY") {
    const t = RECKON.CALM;
    at(reck + 100, "KİMSE ATILMADI", (a) => a.playMercy());
    at(reck + t.CLIMB_AT, "ASANSÖR ZOR ÇIKIYOR", (a) => a.playClimb(1, true));
    at(reck + t.END - 1500, "GAZ", (a) => a.playGas());
    at(reck + t.END + 200, "SABAH: BİRİ AÇLIKTAN ÖLDÜ", (a) => a.playDay());
    at(reck + t.END + 900, "", (a) => a.playStarved());
    at(reck + t.END + 6500, "", (a) => { a.setPitAir(false); a.setDeck(false); });
    return cues.sort((x, y) => x[0] - y[0]);
  }
  const t = RECKON.THROW;
  at(reck, "SESSİZLİK", (a) => a.playHush());
  at(reck + t.PUSH_AT, "İTTİLER", (a) => a.playPush());
  at(reck + t.FALL_AT, "DÜŞÜYOR", (a) => a.playLongFall());
  at(reck + t.NAME_AT, "İSMİ", (a) => a.playStamp());
  at(reck + t.ROLE_AT, { GLUTTON: "OBURDU", INNOCENT: "MASUMDU", BAIT: "YEMDİ" }[thrown], (a) => a.playVerdict(({ GLUTTON: "CAUGHT", INNOCENT: "WRONG", BAIT: "BAIT" } as const)[thrown]));
  if (thrown === "GLUTTON") {
    at(reck + t.CLIMB_AT, "ASANSÖR ÇIKIYOR", (a) => a.playClimb(2, false));
    at(reck + t.END - 1500, "GAZ", (a) => a.playGas());
    at(reck + t.END + 200, "SABAH", (a) => a.playDay());
    at(reck + t.END + 650, "", (a) => a.playMorning());
    at(reck + t.END + 5500, "", (a) => { a.setPitAir(false); a.setDeck(false); });
  } else {
    at(reck + t.CLIMB_AT, "HALAT KOPTU", (a) => a.playCableSnap(false));
    at(reck + t.END - (thrown === "BAIT" ? 0 : 1500), thrown === "BAIT" ? "YEM KAZANDI" : "GAZ", (a) => (thrown === "BAIT" ? a.playWin("BAIT") : a.playGas()));
    at(reck + t.END + (thrown === "BAIT" ? 9000 : 3500), "", (a) => { a.setPitAir(false); a.setDeck(false); });
  }
  return cues.sort((x, y) => x[0] - y[0]);
}
