/**
 * The soundboard: every sound of the game on one page, for listening and choosing. Bundled with the
 * real synth into a single file by `node tools/sound/build.mjs`. Labels are Turkish, for the owner.
 */
import { TAKES, pitAudio, type SoundName, type Talk } from "@/lib/audio";
import { night, type Thrown } from "./night";

type Pad = { id: string; name: string; hint: string; play: () => void; takes?: number; loop?: boolean; of?: SoundName };

let levels = 0;
const one = (of: SoundName, name: string, hint: string): Pad => ({
  id: of, of, name, hint, takes: TAKES[of].takes,
  play: () => void pitAudio.play(of, levels ? { levels, below: true } : {}),
});
const bed = (id: string, name: string, hint: string, set: (on: boolean) => void): Pad => {
  let on = false;
  return { id, name, hint, loop: true, play: () => set((on = !on)) };
};

const GROUPS: [string, Pad[]][] = [
  ["TABLA", [
    one("slabTravel", "GELİYOR", "Altı saniye, gittikçe yakın"),
    one("slabArrive", "GELDİ", "Kilide oturur, tabaklar zıplar"),
    one("slabLeave", "GİDİYOR", "Kilit açılır, zincir indirir"),
    one("leaves", "KANATLAR AÇILDI", "Gece: masa asansör oluyor"),
    one("jumpOn", "ÜSTÜNE ATLADI", "Gece: herkes biniyor"),
    one("ride", "ÜSTÜNE BİNDİN", "El zincirde"),
    one("peek", "AŞAĞI BAKIYORSUN", "Kenara uzanmak"),
  ]],
  ["YEMEK", [
    one("chew", "ÇİĞNEME", "Yerken, 1,7 saniye"),
    one("ate", "TABAK BİTTİ", "Yutkunma, tabak yere"),
    one("ateSecond", "İKİNCİ TABAK", "Bütün hücre duyar"),
    one("hollow", "SAHTE TABAK", "Sadece kandırılan duyar"),
    one("sick", "KUSMA", "Bozuk tabak"),
  ]],
  ["HÜCREDE", [
    one("step", "ADIM, BETON", "Hücrede yürümek"),
    one("stepSteel", "ADIM, ÇELİK", "Asansörde yürümek"),
    one("shove", "İTME", "İki avuç, göğse"),
    one("fallAway", "DELİKTEN GİTTİ", "Bir kat aşağı düşer"),
    one("fallIn", "YUKARIDAN DÜŞTÜ", "Hücrene biri iner"),
    one("fallMe", "SEN DÜŞTÜN", "Rüzgâr, sonra zemin"),
    one("dieMe", "SEN ÖLDÜN", "Dibe kadar"),
  ]],
  ["KENARDA", [
    one("hang", "PARMAK UCUNDA", "Beş saniye, gittikçe kötü"),
    one("pull", "ÇEKİP ÇIKARDI", "El eli bulur"),
    one("climbOut", "KENDİ ÇIKTI", "Kimse gelmedi"),
    one("scream", "İSİMSİZ ÇIĞLIK", "Kuyuda biri. Kim, belli değil"),
    one("shout", "BAŞKA KATTAN SES", "Sadece ses, isim yok"),
  ]],
  ["YEMİN VE TARTI", [
    one("chalk", "TEBEŞİR", "Biri yemin etti"),
    { id: "board", name: "TAHTA AÇILIYOR", hint: "Üç kat, iki çatlak", play: () => pitAudio.playBoard(3, 2) },
    one("slate", "TEK SATIR", "Tahtanın bir parçası"),
    one("crack", "ÇATLAK", "İki hikâye tutmuyor"),
    one("loadHolds", "TAŞIYOR", "Halatlar oturur"),
    one("loadHeavy", "AĞIR", "Çelik inler"),
    one("loadCrushing", "EZİLİYOR", "Halatlar çığlık atar"),
    bed("strainHeavy", "AĞIR, SÜREKLİ", "Akşam boyunca altta", (on) => pitAudio.setLiftStrain(on ? "HEAVY" : "HOLDS")),
    bed("strainCrushing", "EZİLİYOR, SÜREKLİ", "Akşam boyunca altta", (on) => pitAudio.setLiftStrain(on ? "CRUSHING" : "HOLDS")),
  ]],
  ["PARMAKLAR", [
    bed("dread", "GERİLİM, BAŞTA", "Konuşma yeni başladı", (on) => pitAudio.setDread(on ? 0.1 : null)),
    bed("dreadHigh", "GERİLİM, SONDA", "Süre bitiyor", (on) => pitAudio.setDread(on ? 1 : null)),
    one("point", "PARMAK", "Biri birini gösterdi"),
    one("accused", "PARMAK SANA", "Seni gösterdiler"),
    one("mercy", "PARMAK İNDİ", "Biri vazgeçti"),
    one("lastWords", "SON SÖZ", "Lamba tek kişiye döner"),
    bed("lamp", "LAMBA", "Son söz boyunca", (on) => pitAudio.setLamp(on)),
  ]],
  ["İNFAZ", [
    one("hush", "NEFES", "Herkes içine çeker, kimse vermez"),
    one("push", "BÜTÜN ELLER", "Aşağı itiş"),
    one("longFall", "UZUN DÜŞÜŞ", "Sonunda bir şey yere değer"),
    one("stamp", "İSİM", "Çeliğe basılır"),
    one("caught", "OBURDU", "Çelik kapanır"),
    one("wrong", "MASUMDU", "Aynı çelik, uymuyor"),
    one("hooked", "YEMDİ", "Makara boşalır"),
    one("cableSnap", "HALAT KOPTU", "Uç kuyuda savrulur"),
    one("liftFalls", "ASANSÖR DÜŞTÜ", "Son halat da gitti"),
    one("climb", "ÇIKIŞ", "Motor, ilk kez rahat"),
    one("climbHeavy", "ZOR ÇIKIŞ", "Beş asılma"),
    one("gas", "GAZ", "Işıklar söner, gece"),
  ]],
  ["SABAH", [
    one("roster", "KİMLER OLABİLİR", "Oyunun ezgisi, bir kez"),
    one("card", "SENİN KARTIN", "Herkeste aynı ses"),
    one("dayCard", "GÜN KARTI", "Duvar iner"),
    one("morning", "SABAH", "Lambalar ve eski bir korna"),
    one("starved", "AÇLIKTAN ÖLEN", "Tabağı döner, durur"),
    one("blackout", "KARANLIK GÜN", "Şalter iner"),
    one("note", "YATAĞIN ALTINDA NOT", "Kâğıt"),
    one("stone", "CEBİNDE TAŞ", "Sana ait değil"),
    one("heart", "KALBİN", "Canın azaldı"),
  ]],
  ["SONLAR", [
    one("winInmates", "MAHKÛMLAR KAZANDI", "Kapak açılır, ezgi yukarı çıkar"),
    one("winGluttons", "OBURLAR KAZANDI", "Çatal bıçak tempo tutar"),
    one("winBait", "YEM KAZANDI", "Aşağıdan, keyfi yerinde"),
  ]],
  ["DÜĞMELER VE ARKA PLAN", [
    one("press", "BASIŞ", "Her düğme"),
    one("ready", "HAZIR", "Kol sonuna kadar iner"),
    one("refuse", "OLMAZ", "Kol sıkıştı"),
    one("tick", "SANİYE", "Son beş saniye"),
    one("tickLast", "SON SANİYE", "Bitti"),
    one("line", "BİRİ YAZDI", "Dahili hat"),
    bed("air", "ÇUKURUN NEFESİ", "Maç boyunca hiç susmaz", (on) => pitAudio.setPitAir(on)),
    one("drip", "DAMLA", "Arada bir"),
  ]],
];

/* ---------- page ---------- */

declare const WORKER_CODE: string;
const Thread = window.Worker;
window.Worker = class extends Thread {
  constructor() {
    super(URL.createObjectURL(new Blob([WORKER_CODE], { type: "text/javascript" })));
  }
};

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = ""): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};
const inside = pitAudio as unknown as {
  lastTake: Partial<Record<SoundName, number>>;
  mix: { master: GainNode; ctx: AudioContext } | null;
};

const KEY = "pit:rejects";
let rejects = new Set<string>();
try {
  rejects = new Set(JSON.parse(localStorage.getItem(KEY) ?? "[]") as string[]);
} catch {
  // Storage blocked: the marks last until the page closes
}

function choice<T extends string>(label: string, options: readonly (readonly [T, string])[], on: (v: T) => void): HTMLElement {
  const box = el("fieldset", "choice");
  box.append(el("legend", "", label));
  options.forEach(([value, text], i) => {
    const b = el("button", i ? "" : "on", text);
    b.type = "button";
    b.setAttribute("aria-pressed", String(!i));
    b.onclick = () => {
      box.querySelectorAll("button").forEach((x) => {
        x.classList.toggle("on", x === b);
        x.setAttribute("aria-pressed", String(x === b));
      });
      on(value);
    };
    box.append(b);
  });
  return box;
}

/** What a phone would leave of it: one small cone, nothing below 400 Hz. */
function speaker(phone: boolean): void {
  const { mix } = inside;
  if (!mix) return;
  mix.master.disconnect();
  if (!phone) {
    mix.master.connect(mix.ctx.destination);
    return;
  }
  const mono = mix.ctx.createGain();
  mono.channelCount = 1;
  mono.channelCountMode = "explicit";
  let tail: AudioNode = mix.master.connect(mono);
  for (let i = 0; i < 2; i++) {
    const hp = mix.ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 400;
    tail = tail.connect(hp);
  }
  tail.connect(mix.ctx.destination);
}

const root = document.getElementById("board")!;
const now = document.getElementById("now")!;
const bar = document.getElementById("bar")!;
const strip = document.getElementById("strip")!;
let timers: number[] = [];

function stopNight(): void {
  timers.forEach((id) => clearTimeout(id));
  timers = [];
  pitAudio.setDread(null);
  pitAudio.setLiftStrain("HOLDS");
  pitAudio.setLamp(false);
  pitAudio.setPitAir(false);
  pitAudio.setDeck(false);
  pitAudio.stopHeld();
  strip.hidden = true;
  document.querySelectorAll(".pad.loop.on").forEach((x) => (x as HTMLButtonElement).click());
}

function playNight(thrown: Thrown): void {
  stopNight();
  const cues = night(thrown);
  const total = cues[cues.length - 1][0] + 1500;
  strip.hidden = false;
  bar.style.transition = "none";
  bar.style.transform = "scaleX(0)";
  void bar.offsetWidth;
  bar.style.transition = `transform ${total}ms linear`;
  bar.style.transform = "scaleX(1)";
  timers = cues.map(([ms, label, f]) =>
    window.setTimeout(() => {
      if (label) now.textContent = label;
      f(pitAudio);
    }, ms + 150)
  );
  timers.push(window.setTimeout(stopNight, total));
}

let thrown: Thrown = "INNOCENT";
document.getElementById("night")!.onclick = () => playNight(thrown);
document.getElementById("stop")!.onclick = stopNight;
document.getElementById("who")!.append(
  choice<Thrown>("KİM ATILSIN", [["INNOCENT", "MASUM"], ["GLUTTON", "OBUR"], ["BAIT", "YEM"], ["NOBODY", "KİMSE"]], (v) => (thrown = v))
);
document.getElementById("tools")!.append(
  choice("NEREDEN GELSİN", [["0", "BURADA"], ["1", "BİR KAT AŞAĞI"], ["2", "İKİ KAT"]], (v) => (levels = Number(v))),
  choice<Talk>("ODA", [["NONE", "YAZILI"], ["ROOM", "MİKROFON AÇIK"], ["SPEAKING", "BİRİ KONUŞUYOR"]], (v) => pitAudio.setTalk(v)),
  choice("HOPARLÖR", [["0", "NORMAL"], ["1", "TELEFON GİBİ"]], (v) => speaker(v === "1"))
);

const all = GROUPS.flatMap(([, pads]) => pads);
const list = document.getElementById("rejects")!;
const copy = document.getElementById("copy") as HTMLButtonElement;
function showRejects(): void {
  const names = all.filter((p) => rejects.has(p.id));
  list.textContent = names.length ? names.map((p) => p.name).join(", ") : "Beğenmediğin sesin köşesindeki OLMAMIŞ yazısına bas. Liste burada birikir.";
  copy.hidden = !names.length;
  copy.onclick = async () => {
    const text = `Bu sesler değişsin: ${names.map((p) => `${p.name} (${p.id})`).join(", ")}`;
    try {
      await navigator.clipboard.writeText(text);
      copy.textContent = "KOPYALANDI";
    } catch {
      window.prompt("Kopyala:", text);
    }
    window.setTimeout(() => (copy.textContent = "LİSTEYİ KOPYALA"), 1500);
  };
  try {
    localStorage.setItem(KEY, JSON.stringify([...rejects]));
  } catch {
    // Storage blocked
  }
}

for (const [title, pads] of GROUPS) {
  const section = el("section");
  section.append(el("h2", "", title));
  const grid = el("div", "grid");
  for (const p of pads) {
    const cell = el("div", "cell");
    const b = el("button", `pad${p.loop ? " loop" : ""}`);
    b.type = "button";
    b.dataset.id = p.id;
    b.append(el("span", "name", p.name), el("span", "hint", p.hint));
    const pips = el("span", "pips");
    for (let i = 0; i < (p.takes ?? 0); i++) if ((p.takes ?? 0) > 1) pips.append(el("i"));
    if (p.loop) pips.append(el("em", "", "AÇIK KALIR"));
    b.append(pips);
    b.onclick = () => {
      p.play();
      if (p.loop) {
        b.classList.toggle("on");
        return;
      }
      b.classList.remove("hit");
      void b.offsetWidth;
      b.classList.add("hit");
      const take = p.of ? inside.lastTake[p.of] : undefined;
      pips.querySelectorAll("i").forEach((x, i) => x.classList.toggle("on", i === take));
    };
    const no = el("button", `no${rejects.has(p.id) ? " on" : ""}`, "OLMAMIŞ");
    no.type = "button";
    no.setAttribute("aria-label", `${p.name}: olmamış`);
    no.onclick = () => {
      if (rejects.has(p.id)) rejects.delete(p.id);
      else rejects.add(p.id);
      no.classList.toggle("on", rejects.has(p.id));
      showRejects();
    };
    cell.append(b, no);
    grid.append(cell);
  }
  section.append(grid);
  root.append(section);
}
showRejects();
