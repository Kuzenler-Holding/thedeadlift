#!/usr/bin/env node
// Builds the soundboard into one file that works offline: node tools/sound/build.mjs <out.html>
// Fonts are taken from the last `next build`, if there is one next to it (or in $NEXT_DIR).
import cp from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const here = import.meta.dirname;
const root = path.join(here, "../..");
const out = path.resolve(process.argv[2] ?? "soundboard.html");
const bundle = (entry, ...more) =>
  cp
    .execFileSync(
      path.join(root, "node_modules/.bin/esbuild"),
      [entry, "--bundle", "--minify", "--format=iife", "--target=es2020", "--charset=utf8", `--alias:@=${root}/src`, ...more],
      { maxBuffer: 1 << 26 }
    )
    .toString();
// One file has no second file to run a worker from, so the page carries its code as text
const worker = bundle(path.join(root, "src/lib/sound/worker.ts"));
const code = `const WORKER_CODE=${JSON.stringify(worker)};${bundle(path.join(here, "board.ts"), '--define:import.meta.url="http://one.file/"')}`;

/** The two faces of the game, only the letters Turkish needs. */
function fonts() {
  const dir = path.join(process.env.NEXT_DIR ?? path.join(root, ".next"), "static");
  if (!fs.existsSync(dir)) return "";
  const css = fs.readdirSync(dir, { recursive: true }).filter((f) => String(f).endsWith(".css"));
  let faces = "";
  for (const file of css) {
    for (const [rule] of fs.readFileSync(path.join(dir, String(file)), "utf8").matchAll(/@font-face\{[^}]*\}/g)) {
      const family = /font-family:\s*"?([^;"]+)/.exec(rule)?.[1];
      const weight = /font-weight:\s*(\d+)/.exec(rule)?.[1];
      const range = /unicode-range:([^;}]+)/.exec(rule)?.[1] ?? "";
      const url = /url\(([^)]+)\)/.exec(rule)?.[1];
      if (!url || !/^U\+(\?\?|0000-00FF|100-2BA|0100-02BA)/i.test(range.trim())) continue;
      if (family !== "Anton" && !(family === "IBM Plex Mono" && ["500", "700"].includes(weight))) continue;
      const data = fs.readFileSync(path.join(dir, "media", path.basename(url))).toString("base64");
      faces += `@font-face{font-family:"${family}";font-weight:${weight};src:url(data:font/woff2;base64,${data}) format("woff2");unicode-range:${range}}\n`;
    }
  }
  return faces;
}

const page = fs.readFileSync(path.join(here, "board.html"), "utf8");
fs.mkdirSync(path.dirname(out), { recursive: true });
// Function replacements: the code is full of dollar signs
fs.writeFileSync(out, page.replace("/*FONTS*/", fonts).replace("/*CODE*/", () => code.replace(/<\/script/g, "<\\/script")));
console.log(`${out} ${(fs.statSync(out).size / 1024).toFixed(0)} kB`);
