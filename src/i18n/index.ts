import { GAME_TITLE } from "@/config/game";
import { JOBS } from "@/game/rules";
import type { Award, ChatLine, PitView } from "@/game/types";
import { de } from "./locales/de";
import { en } from "./locales/en";
import { es } from "./locales/es";
import { fr } from "./locales/fr";
import { tr } from "./locales/tr";
import { DEFAULT_LOCALE, LOCALES, LOCALE_META, type DeepString, type Locale } from "./types";

export { DEFAULT_LOCALE, LOCALES, LOCALE_META, type Locale };
export type Messages = DeepString<typeof en>;

export const MESSAGES: Record<Locale, Messages> = { en, tr, de, fr, es };

const STORAGE_KEY = "tdl_locale";

export function isLocale(raw: unknown): raw is Locale {
  return typeof raw === "string" && (LOCALES as readonly string[]).includes(raw);
}

export function detectBrowserLocale(): Locale {
  if (typeof navigator === "undefined") return DEFAULT_LOCALE;
  const candidates = navigator.languages?.length ? navigator.languages : [navigator.language];
  for (const tag of candidates) {
    const base = tag.toLowerCase().split("-")[0];
    if (isLocale(base)) return base;
  }
  return DEFAULT_LOCALE;
}

let currentLocale: Locale = DEFAULT_LOCALE;
let initialized = false;
const listeners = new Set<() => void>();

function readStoredLocale(): Locale | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return isLocale(raw) ? raw : null;
  } catch {
    return null;
  }
}

export function initLocale(): Locale {
  if (initialized || typeof window === "undefined") return currentLocale;
  initialized = true;
  currentLocale = readStoredLocale() ?? detectBrowserLocale();
  return currentLocale;
}

export function getLocale(): Locale {
  if (!initialized && typeof window !== "undefined") return initLocale();
  return currentLocale;
}

export function setLocale(next: Locale): void {
  if (!isLocale(next)) return;
  initialized = true;
  if (next === currentLocale) return;
  currentLocale = next;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Storage blocked: keep in memory for this session
    }
    syncDocumentMeta(next);
  }
  for (const fn of listeners) fn();
}

function setMetaContent(selector: string, content: string): void {
  const els = document.head?.querySelectorAll(selector);
  if (!els) return;
  for (const el of els) {
    if (el.getAttribute("content") !== content) el.setAttribute("content", content);
  }
}

/** Keeps `<html lang>`, tab title, and SEO/social meta tags synced to the active locale. */
export function syncDocumentMeta(locale: Locale): void {
  if (typeof document === "undefined") return;
  const { subtitle, description } = MESSAGES[locale].game;
  const title = `${GAME_TITLE} — ${subtitle}`;
  if (document.documentElement.lang !== locale) document.documentElement.lang = locale;
  if (document.title !== title) document.title = title;
  setMetaContent('meta[name="description"]', description);
  setMetaContent('meta[property="og:title"]', title);
  setMetaContent('meta[property="og:description"]', description);
  setMetaContent('meta[property="og:locale"]', LOCALE_META[locale].og);
  setMetaContent('meta[name="twitter:title"]', title);
  setMetaContent('meta[name="twitter:description"]', description);
}

export function subscribeLocale(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** Simple `{key}` interpolation. Missing placeholders are left untouched. */
export function fmt(template: string, vars?: Record<string, string | number>): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    vars[key] !== undefined && vars[key] !== null ? String(vars[key]) : match
  );
}

/** Localized natural list join: `A, B AND C`. */
export function formatList(names: string[], locale: Locale): string {
  if (names.length <= 1) return names.join("");
  const conj = MESSAGES[locale].common.and;
  return `${names.slice(0, -1).join(", ")} ${conj} ${names.at(-1)}`;
}

const NEEDS_INMATES_RE = /^THE PIT NEEDS (\d+) INMATES$/;

export function translateError(raw: string | null, locale: Locale): string | null {
  if (!raw) return raw;
  const dict = MESSAGES[locale].errors as Record<string, string>;
  const exact = dict[raw];
  if (exact) return exact;
  const m = raw.match(NEEDS_INMATES_RE);
  if (m) return fmt(dict.needsInmates, { n: m[1] });
  return raw;
}

export function translateWinReason(raw: string, locale: Locale): string {
  const dict = MESSAGES[locale].winReasons;
  return dict[raw] ?? raw;
}

export function formatAward(award: Award, locale: Locale): { title: string; line: string } {
  if (!award.id) return { title: award.title, line: award.line };
  const m = MESSAGES[locale];
  const entry = m.awards[award.id];
  const n = award.n ?? 1;
  const tpl = n === 1 ? entry.one : entry.many;
  const job = award.job ? m.jobs[award.job].title : "";
  return { title: entry.title, line: fmt(tpl, { n, job }) };
}

/** Display sender name for a chat line, translating YOU and anonymous shaft voices. */
export function formatChatSender(view: PitView, line: ChatLine, locale: Locale): string {
  const m = MESSAGES[locale];
  if (line.fromId === view.me.id) return m.common.you;
  if (line.voice === "ABOVE" && !line.fromId) return m.chat.voiceAbove;
  if (line.voice === "BELOW" && !line.fromId) return m.chat.voiceBelow;
  if (line.fromName === "A VOICE FROM ABOVE") return m.chat.voiceAbove;
  if (line.fromName === "A VOICE FROM BELOW") return m.chat.voiceBelow;
  return line.fromName;
}

const applyHand = (text: string, style: number, locale: Locale): string => {
  switch (style % 5) {
    case 1:
      return text.toLocaleLowerCase(locale).replace(/\.$/, "").replace(/\. /g, "... ");
    case 3:
      return text.toLocaleUpperCase(locale);
    case 4:
      return text.replace(/\.$/, "");
    default:
      return text;
  }
};

function restoreNames(text: string, names: readonly string[]): string {
  return names.reduce((acc, name) => {
    const clean = name.replace(/[^\p{L}\p{N} _-]/gu, "");
    if (!clean) return acc;
    return acc.replace(new RegExp(`(?<![\\p{L}\\p{N}])${clean}(?![\\p{L}\\p{N}])`, "giu"), name);
  }, text);
}

/** Render a bot/structured chat line in the viewer's locale; leave human free-text untouched. */
export function formatChatLine(view: PitView, line: ChatLine, locale: Locale): string {
  const spec = line.spec;
  if (!spec) return line.text;
  const chat = MESSAGES[locale].chat;
  let tpl: string | undefined;
  let vars: Record<string, string | number> = {};

  if (spec.kind === "CLAIM") {
    const pool = chat.claims[spec.claim];
    tpl = pool[spec.idx % pool.length];
    vars = { ...(spec.p ?? {}) };
    if (spec.job !== undefined) {
      vars.J = MESSAGES[locale].jobs[spec.job]?.claim ?? JOBS[spec.job]?.title ?? "";
    }
    if (tpl.includes("{T}") && vars.T === undefined) vars.T = chat.somebody;
  } else if (spec.kind === "CRACK") {
    const pool = spec.above !== null ? chat.crackAbove : chat.crackSame;
    tpl = pool[spec.idx % pool.length];
    vars = spec.above !== null ? { X: spec.above, Y: spec.floor } : { Y: spec.floor };
  } else if (spec.kind === "ASIDE") {
    const bank = chat.asides[spec.voice % chat.asides.length];
    tpl = bank[spec.idx % bank.length];
  } else if (spec.kind === "SHOUT") {
    tpl = chat.shouts[spec.idx % chat.shouts.length];
    vars = { N: spec.n };
  }

  if (!tpl) return line.text;
  const filled = fmt(tpl, vars);
  if (spec.style === undefined) return filled;
  const styled = applyHand(filled, spec.style, locale);
  return restoreNames(styled, view.players.map((p) => p.name));
}
