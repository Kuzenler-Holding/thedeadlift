/**
 * Keeps real browsers open so an agent can play the game one command at a time.
 *   node tools/playtest/daemon.cjs [port]      (then drive it with play.cjs)
 *
 * Solo seats run on a frozen clock: the match only moves while a command runs, so a slow
 * thinker still plays at full speed. Online seats share a server and always run live.
 */
const http = require("node:http");
const path = require("node:path");
const fs = require("node:fs");
const { chromium } = require("playwright");

const PORT = Number(process.argv[2] || 7788);
const OUT = process.env.PLAYTEST_OUT || path.join(require("node:os").tmpdir(), "playtest");
fs.mkdirSync(OUT, { recursive: true });

const SIZES = {
  desktop: { viewport: { width: 1440, height: 900 } },
  laptop: { viewport: { width: 1280, height: 640 } },
  phone: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
  landscape: { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true },
};
const KEYS = { space: " ", up: "ArrowUp", down: "ArrowDown", left: "ArrowLeft", right: "ArrowRight", enter: "Enter", esc: "Escape" };
const seats = new Map();
let browser;

const key = (k) => KEYS[k.toLowerCase()] ?? k;
const seatOf = (name) => {
  const s = seats.get(name);
  if (!s) throw new Error(`no seat "${name}". Open one first: play.cjs ${name} open`);
  return s;
};

async function pass(seat, ms) {
  if (seat.frozen) await seat.page.clock.runFor(ms);
  else await seat.page.waitForTimeout(ms);
}

async function shot(seat, name) {
  const file = path.join(OUT, `${seat.name}-${name || String(++seat.shots).padStart(3, "0")}.png`);
  await seat.page.screenshot({ path: file, animations: "allow" });
  return file;
}

const COMMANDS = {
  /** open [url] [desktop|laptop|phone|landscape] [live|frozen] */
  async open(name, [url = "http://localhost:3000", size = "desktop", mode = "frozen"]) {
    await seats.get(name)?.context.close();
    browser ??= await chromium.launch();
    const context = await browser.newContext(SIZES[size] ?? SIZES.desktop);
    const page = await context.newPage();
    const seat = { name, context, page, frozen: mode !== "live", shots: 0, log: [] };
    page.on("pageerror", (e) => seat.log.push(`PAGE ERROR ${e.message}`));
    page.on("console", (m) => m.type() === "error" && seat.log.push(`console ${m.text().slice(0, 300)}`));
    if (seat.frozen) await page.clock.install();
    await page.goto(url, { waitUntil: "load" });
    if (seat.frozen) {
      await page.waitForTimeout(700);
      await page.clock.pauseAt(new Date(Date.now() + 3000));
    } else await page.waitForTimeout(1500);
    seats.set(name, seat);
    return hud(seat);
  },
  async wait(name, [ms = "1000"]) {
    await pass(seatOf(name), Number(ms));
    return hud(seatOf(name));
  },
  /** hold w+e 800 : keys held together while the clock runs */
  async hold(name, [combo, ms = "500"]) {
    const s = seatOf(name);
    const ks = combo.split("+").map(key);
    for (const k of ks) await s.page.keyboard.down(k);
    await pass(s, Number(ms));
    for (const k of ks) await s.page.keyboard.up(k);
    await pass(s, 32);
    return hud(s);
  },
  async tap(name, [k]) {
    const s = seatOf(name);
    await s.page.keyboard.press(key(k));
    await pass(s, 60);
    return hud(s);
  },
  /** click "PLAY SOLO" : first visible button or link containing the text */
  async click(name, words) {
    const s = seatOf(name);
    const text = words.join(" ");
    const b = s.page.locator("button:visible, a:visible").filter({ hasText: text }).first();
    await b.click({ timeout: 4000 });
    await pass(s, 120);
    return hud(s);
  },
  async clickxy(name, [x, y]) {
    const s = seatOf(name);
    await s.page.mouse.click(Number(x), Number(y));
    await pass(s, 60);
    return hud(s);
  },
  /** press CRANK 2500 : hold an on-screen button down, the way a thumb does */
  async press(name, words) {
    const s = seatOf(name);
    const ms = Number(words.at(-1)) || 1000;
    const text = (Number(words.at(-1)) ? words.slice(0, -1) : words).join(" ");
    const box = await s.page.locator("button:visible").filter({ hasText: text }).first().boundingBox({ timeout: 4000 });
    await s.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await s.page.mouse.down();
    await pass(s, ms);
    await s.page.mouse.up();
    await pass(s, 60);
    return hud(s);
  },
  /**
   * pit "me.job='WEIGHER'; s.twist='BLACKOUT'" : solo seats on a build with NEXT_PUBLIC_PIT_DEBUG=1.
   * Rewrites the running match (s = GameState, me = your PlayerState), for reaching rare screens.
   */
  async pit(name, words) {
    const seat = seatOf(name);
    const out = await seat.page.evaluate((code) => {
      const pit = window.__pit;
      if (!pit?.state()) return "no solo match, or not a NEXT_PUBLIC_PIT_DEBUG=1 build";
      const s = pit.state();
      const got = new Function("s", "me", `${code.includes(";") || code.includes("=") ? code : `return ${code}`}`)(s, s.players[0]);
      pit.publish();
      return JSON.stringify(got ?? "ok");
    }, words.join(" "));
    await pass(seat, 60);
    return out;
  },
  /** type <text> : types into the focused field; fill <n> <text> targets the nth input */
  async fill(name, [n, ...words]) {
    const s = seatOf(name);
    await s.page.locator("input:visible").nth(Number(n)).fill(words.join(" "));
    await pass(s, 32);
    return "ok";
  },
  async say(name, words) {
    const s = seatOf(name);
    await s.page.locator("input:visible").last().fill(words.join(" "));
    await s.page.keyboard.press("Enter");
    await pass(s, 60);
    return hud(s);
  },
  async shot(name, [label]) {
    return shot(seatOf(name), label);
  },
  /** film <ms> <frames> [keys] : contact sheet, the way to judge motion and juice */
  async film(name, [ms = "2000", frames = "9", combo]) {
    const s = seatOf(name);
    const ks = combo ? combo.split("+").map(key) : [];
    const n = Number(frames);
    const imgs = [];
    for (const k of ks) await s.page.keyboard.down(k);
    for (let i = 0; i < n; i++) {
      imgs.push((await s.page.screenshot({ type: "jpeg", quality: 70 })).toString("base64"));
      await pass(s, Number(ms) / n);
    }
    for (const k of ks) await s.page.keyboard.up(k);
    const sheet = await browser.newPage({ viewport: { width: 1800, height: 1200 } });
    const cols = Math.ceil(Math.sqrt(n));
    await sheet.setContent(
      `<body style="margin:0;background:#000;display:grid;grid-template-columns:repeat(${cols},1fr);gap:4px">${imgs
        .map((b) => `<img style="width:100%" src="data:image/jpeg;base64,${b}">`)
        .join("")}`
    );
    const file = path.join(OUT, `${name}-film-${++s.shots}.png`);
    await sheet.screenshot({ path: file, fullPage: true });
    await sheet.close();
    return file;
  },
  async hud(name) {
    return hud(seatOf(name));
  },
  /** until "WHO COMES OFF" 60000 : run the clock until that text shows */
  async until(name, words) {
    const s = seatOf(name);
    const max = Number(words.at(-1)) || 60000;
    const text = (Number(words.at(-1)) ? words.slice(0, -1) : words).join(" ").toUpperCase();
    for (let t = 0; t < max; t += 500) {
      if ((await s.page.locator("body").innerText()).toUpperCase().includes(text)) return hud(s);
      await pass(s, 500);
    }
    return `NOT SEEN after ${max} ms\n${await hud(s)}`;
  },
  async eval(name, words) {
    const s = seatOf(name);
    return JSON.stringify(await s.page.evaluate(words.join(" ")), null, 1);
  },
  async log(name) {
    return seatOf(name).log.splice(0).join("\n") || "no errors";
  },
  async close(name) {
    await seatOf(name).context.close();
    seats.delete(name);
    return "closed";
  },
};

async function hud(seat) {
  const text = await seat.page.locator("body").innerText();
  const errs = seat.log.length ? `\n!! ${seat.log.length} errors, see: log` : "";
  return text.split("\n").map((l) => l.trim()).filter(Boolean).join(" | ") + errs;
}

http
  .createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", async () => {
      try {
        const [name, cmd, ...args] = JSON.parse(body);
        if (!COMMANDS[cmd]) throw new Error(`commands: ${Object.keys(COMMANDS).join(", ")}`);
        res.end(String(await COMMANDS[cmd](name, args)));
      } catch (e) {
        res.statusCode = 500;
        res.end(`FAILED ${e.message.split("\n").slice(0, 4).join(" ")}`);
      }
    });
  })
  .listen(PORT, "127.0.0.1", () => console.log(`playtest daemon on ${PORT}, pictures in ${OUT}`));
