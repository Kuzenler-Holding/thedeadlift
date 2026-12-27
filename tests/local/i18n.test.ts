// @vitest-environment jsdom
import { describe, expect, test } from "vitest";
import { advance, applyAction, byId, alive, nextWake } from "@/game/engine";
import { CLAIM_LINES } from "@/game/lines";
import { ROOM_VERSION, TOO_OLD } from "@/lib/roomVersion";
import { GAME_TITLE } from "@/config/game";
import {
  LOCALES,
  LOCALE_META,
  MESSAGES,
  fmt,
  formatAward,
  formatChatLine,
  formatChatSender,
  formatList,
  syncDocumentMeta,
  translateError,
  translateWinReason,
  type Locale,
} from "@/i18n";
import { viewFor } from "@/game/view";
import { startBots } from "../playOut";
import { feeding, now, toStage } from "../pit";

const placeholdersOf = (s: string) => [...new Set([...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]))].sort();

function walkCompare(base: unknown, other: unknown, path: string, locale: Locale, issues: string[]) {
  if (typeof base === "string") {
    if (typeof other !== "string") {
      issues.push(`${locale}:${path} expected string, got ${typeof other}`);
      return;
    }
    if (base.length > 0 && other.trim().length === 0) {
      issues.push(`${locale}:${path} is empty`);
    }
    if (/\b(TODO|FIXME)\b/.test(other)) {
      issues.push(`${locale}:${path} contains TODO/FIXME`);
    }
    const bp = placeholdersOf(base);
    const op = placeholdersOf(other);
    if (bp.join(",") !== op.join(",")) {
      issues.push(`${locale}:${path} placeholder mismatch: expected [${bp.join(",")}] got [${op.join(",")}]`);
    }
    return;
  }
  if (Array.isArray(base)) {
    if (!Array.isArray(other) || other.length !== base.length) {
      issues.push(`${locale}:${path} array length mismatch: expected ${base.length} got ${Array.isArray(other) ? other.length : "non-array"}`);
      return;
    }
    base.forEach((item, i) => walkCompare(item, other[i], `${path}[${i}]`, locale, issues));
    return;
  }
  if (base && typeof base === "object") {
    if (!other || typeof other !== "object") {
      issues.push(`${locale}:${path} expected object`);
      return;
    }
    const bObj = base as Record<string, unknown>;
    const oObj = other as Record<string, unknown>;
    const bKeys = Object.keys(bObj).sort();
    const oKeys = Object.keys(oObj).sort();
    if (bKeys.join(",") !== oKeys.join(",")) {
      issues.push(`${locale}:${path} key mismatch: expected [${bKeys.join(",")}] got [${oKeys.join(",")}]`);
      return;
    }
    for (const k of bKeys) walkCompare(bObj[k], oObj[k], path ? `${path}.${k}` : k, locale, issues);
  }
}

describe("i18n parity & formatting", () => {
  test("all 5 locales share 100% key, array-length, and placeholder parity with en", () => {
    const issues: string[] = [];
    for (const locale of LOCALES) {
      if (locale === "en") continue;
      walkCompare(MESSAGES.en, MESSAGES[locale], "", locale, issues);
    }
    expect(issues).toEqual([]);
  });

  test("en.chat.claims matches engine CLAIM_LINES lengths", () => {
    for (const [kind, lines] of Object.entries(CLAIM_LINES)) {
      const k = kind as keyof typeof CLAIM_LINES;
      for (const locale of LOCALES) {
        expect(MESSAGES[locale].chat.claims[k], `${locale}.chat.claims.${k}`).toHaveLength(lines.length);
      }
    }
  });

  test("translateError translates known errors and dynamic inmate counts across all locales", () => {
    const canonical = [
      TOO_OLD,
      "MATCH ALREADY STARTED",
      "ROOM IS FULL",
      "NO PIT WITH THAT CODE",
      "THIS PIT IS GONE",
      "ONLY THE HOST STARTS",
      "NO FOOD HERE",
      "RIDERS CAN'T EAT",
      "GET CLOSER",
      "ONCE A DAY",
      "SHORTER. NOBODY LISTENS THAT LONG",
      "ONLINE ROOMS ARE BEING UPDATED. TRY AGAIN SOON",
      "THE PIT DID NOT ANSWER. TRY AGAIN",
      "NOBODY HEARS YOU. THE LINE IS DEAD",
      "ONLINE PLAY IS NOT CONNECTED",
    ];
    expect(ROOM_VERSION).toBeGreaterThan(0);
    for (const locale of LOCALES) {
      for (const err of canonical) {
        const out = translateError(err, locale);
        expect(out).toBeTruthy();
        if (locale !== "en") expect(out).not.toBe(err);
      }
      const needs = translateError("THE PIT NEEDS 4 INMATES", locale)!;
      expect(needs).toContain("4");
      expect(needs).not.toContain("{n}");
      if (locale !== "en") expect(needs).not.toBe("THE PIT NEEDS 4 INMATES");
    }
    expect(translateError("UNKNOWN CUSTOM ERROR", "tr")).toBe("UNKNOWN CUSTOM ERROR");
    expect(translateError(null, "tr")).toBeNull();
  });

  test("translateWinReason and formatList work in all locales", () => {
    const reasons = Object.keys(MESSAGES.en.winReasons);
    for (const locale of LOCALES) {
      for (const r of reasons) {
        expect(translateWinReason(r, locale)).toBeTruthy();
      }
      const joined = formatList(["ANA", "BORIS", "CAN"], locale);
      expect(joined).toContain("ANA");
      expect(joined).toContain(MESSAGES[locale].common.and);
      expect(joined).toContain("CAN");
    }
  });

  test("formatChatLine localizes bot claims/cracks/asides without leaking placeholders, and keeps human free-text verbatim", () => {
    const s = feeding(8);
    toStage(s, "TALK");
    const [human, bot] = alive(s);
    applyAction(s, human.id, { type: "SAY", text: "özel mesaj test 123" }, now(s));
    applyAction(s, bot.id, { type: "CLAIM", kind: "I_AM", job: "WEIGHER" }, now(s));
    applyAction(s, bot.id, { type: "CLAIM", kind: "ATE_EXTRA", targetId: human.id }, now(s));
    const view = viewFor(s, human.id, now(s), "LOCAL")!;
    const humanLine = view.chat.find((l) => l.fromId === human.id && !l.claim)!;
    const claimLines = view.chat.filter((l) => l.claim);
    expect(claimLines.length).toBeGreaterThanOrEqual(2);
    for (const locale of LOCALES) {
      expect(formatChatLine(view, humanLine, locale)).toBe("özel mesaj test 123");
      for (const l of claimLines) {
        const rendered = formatChatLine(view, l, locale);
        expect(rendered).toBeTruthy();
        expect(rendered).not.toMatch(/\{[A-Z]\}/);
      }
      expect(formatChatSender(view, humanLine, locale)).toBe(MESSAGES[locale].common.you);
      expect(
        formatChatSender(
          view,
          { ...humanLine, fromId: "", fromName: "A VOICE FROM ABOVE", voice: "ABOVE" },
          locale
        )
      ).toBe(MESSAGES[locale].chat.voiceAbove);
    }
  });

  test("formatAward renders localized titles and lines across all locales", () => {
    const s = startBots(8, 99);
    while (s.phase !== "ENDED") advance(s, nextWake(s));
    const view = viewFor(s, "p1", now(s), "LOCAL")!;
    expect(view.awards!.length).toBeGreaterThan(0);
    for (const locale of LOCALES) {
      for (const award of view.awards!) {
        const out = formatAward(award, locale);
        expect(out.title.trim().length).toBeGreaterThan(0);
        expect(out.line.trim().length).toBeGreaterThan(0);
        expect(out.line).not.toMatch(/\{(n|job)\}/);
      }
    }
    expect(fmt(MESSAGES.tr.intel.NOTE_PAID, { n: 20 })).toContain("20");
  });

  test("Turkish bot claim lines preserve player names and use Turkish casing", () => {
    const s = feeding(6);
    toStage(s, "TALK");
    const [a, b] = alive(s);
    a.name = "İSMAİL";
    applyAction(s, b.id, { type: "CLAIM", kind: "LIED", targetId: a.id }, now(s));
    const view = viewFor(s, a.id, now(s), "LOCAL")!;
    const line = view.chat.at(-1)!;
    expect(line.spec?.kind).toBe("CLAIM");
    const trLine = formatChatLine(view, line, "tr");
    expect(trLine).toContain("İSMAİL");
    expect(trLine).not.toMatch(/\{[A-Z]\}/);
  });

  test("bots react to free-text questions in TR, DE, FR, and ES", () => {
    const prompts = [
      "neden iki yedin?",
      "warum hast du gelogen?",
      "pourquoi tu as mangé deux fois?",
      "por qué comiste dos?",
    ];
    for (const text of prompts) {
      const s = startBots(8, 77);
      const me = byId(s, "p1")!;
      Object.assign(me, { bot: false, brain: null });
      toStage(s, "TALK");
      const target = alive(s).find((p) => p.brain)!;
      applyAction(s, me.id, { type: "SAY", text: `${target.name} ${text}` }, now(s));
      const asked = now(s);
      while (s.stage === "TALK" && now(s) < asked + 12000) advance(s, nextWake(s));
      expect(s.chat.some((l) => l.at > asked && l.fromId === target.id), text).toBe(true);
    }
  });

  test("syncDocumentMeta updates lang, tab title, and SEO/social meta tags across all locales", () => {
    const head = document.head;
    head.innerHTML = [
      '<meta name="description" content="" />',
      '<meta property="og:title" content="" />',
      '<meta property="og:description" content="" />',
      '<meta property="og:locale" content="" />',
      '<meta name="twitter:title" content="" />',
      '<meta name="twitter:description" content="" />',
    ].join("");
    for (const locale of LOCALES) {
      syncDocumentMeta(locale);
      const expectedTitle = `${GAME_TITLE} — ${MESSAGES[locale].game.subtitle}`;
      const expectedDesc = MESSAGES[locale].game.description;
      expect(document.documentElement.lang).toBe(locale);
      expect(document.title).toBe(expectedTitle);
      expect(head.querySelector('meta[name="description"]')?.getAttribute("content")).toBe(expectedDesc);
      expect(head.querySelector('meta[property="og:title"]')?.getAttribute("content")).toBe(expectedTitle);
      expect(head.querySelector('meta[property="og:description"]')?.getAttribute("content")).toBe(expectedDesc);
      expect(head.querySelector('meta[property="og:locale"]')?.getAttribute("content")).toBe(LOCALE_META[locale].og);
      expect(head.querySelector('meta[name="twitter:title"]')?.getAttribute("content")).toBe(expectedTitle);
      expect(head.querySelector('meta[name="twitter:description"]')?.getAttribute("content")).toBe(expectedDesc);
    }
  });
});
