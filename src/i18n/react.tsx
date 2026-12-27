"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { GlobeIcon } from "@/components/icons/PrisonIcons";
import { pitAudio } from "@/lib/audio";
import {
  DEFAULT_LOCALE,
  LOCALES,
  LOCALE_META,
  MESSAGES,
  fmt,
  formatList,
  getLocale,
  initLocale,
  setLocale,
  subscribeLocale,
  syncDocumentMeta,
  translateError,
  type Locale,
} from "./index";

export { LOCALES, LOCALE_META, type Locale };

export function useLocale(): Locale {
  return useSyncExternalStore(subscribeLocale, getLocale, () => DEFAULT_LOCALE);
}

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const locale = useLocale();

  useEffect(() => {
    const initial = initLocale();
    if (initial !== DEFAULT_LOCALE) setLocale(initial);
    syncDocumentMeta(initial);
  }, []);

  useEffect(() => {
    const apply = () => syncDocumentMeta(locale);
    apply();
    // Next.js may finish streaming <title>/<meta> after mount; keep them synced.
    const observer = new MutationObserver(apply);
    observer.observe(document.head, { childList: true, subtree: true });
    const timer = window.setTimeout(() => observer.disconnect(), 4000);
    return () => {
      observer.disconnect();
      window.clearTimeout(timer);
    };
  }, [locale]);

  return <>{children}</>;
}

export function useI18n() {
  const locale = useLocale();
  const m = MESSAGES[locale];
  const list = useCallback((names: string[]) => formatList(names, locale), [locale]);
  const err = useCallback((raw: string | null) => translateError(raw, locale), [locale]);
  return useMemo(() => ({ locale, setLocale, m, fmt, list, err }), [locale, m, list, err]);
}

/** Hard-edged stencil globe language picker matching DEC-021 grindhouse aesthetic. */
export function LanguageStrip({
  variant,
  className = "",
}: {
  variant: "corner" | "menu";
  className?: string;
}) {
  const { locale, setLocale: pick, m } = useI18n();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [open]);

  const choose = (code: Locale) => {
    pitAudio.playClick();
    pick(code);
    setOpen(false);
  };

  if (variant === "corner") {
    return (
      <div ref={rootRef} className={`pointer-events-auto relative ${className}`}>
        <button
          type="button"
          aria-label={m.common.languageAria}
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => {
            pitAudio.playClick();
            setOpen((v) => !v);
          }}
          className={`pit-onscene flex h-11 items-center gap-1.5 px-2 font-display text-lg uppercase leading-none transition-colors ${
            open ? "bg-pit-steel text-pit-signal" : "text-pit-bone/80 hover:text-pit-bone"
          }`}
        >
          <GlobeIcon className="h-6 w-6" />
          <span>{LOCALE_META[locale].code}</span>
        </button>

        {open && (
          <div
            role="menu"
            aria-label={m.common.languageAria}
            className="pit-slate pit-rise absolute right-0 top-full z-30 mt-2 w-44 border border-pit-border p-1"
            style={{ boxShadow: "0 4px 0 #000" }}
          >
            {LOCALES.map((code) => {
              const active = code === locale;
              const meta = LOCALE_META[code];
              return (
                <button
                  key={code}
                  type="button"
                  role="menuitemradio"
                  aria-checked={active}
                  onClick={() => choose(code)}
                  className={`flex min-h-10 w-full items-center gap-3 px-3 py-1.5 text-left transition-colors ${
                    active
                      ? "bg-pit-signal text-pit-void"
                      : "text-pit-bone/85 hover:bg-pit-bone/12 hover:text-pit-bone"
                  }`}
                >
                  <span className="w-7 font-display text-lg uppercase leading-none tracking-wider">
                    {meta.code}
                  </span>
                  <span className="font-mono text-sm font-medium leading-none">{meta.native}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  return (
    <div ref={rootRef} className={className}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => {
          pitAudio.playClick();
          setOpen((v) => !v);
        }}
        className="flex items-center gap-3 py-2 text-left font-display text-5xl uppercase leading-[1.12] text-pit-bone hover:text-pit-signal land:py-1 land:text-3xl"
      >
        <GlobeIcon className="h-9 w-9 shrink-0 land:h-6 land:w-6" />
        <span>
          {m.common.language} <span className="text-pit-signal">{LOCALE_META[locale].native}</span>
        </span>
      </button>

      {open && (
        <div
          role="menu"
          aria-label={m.common.languageAria}
          className="my-1 ml-2 flex flex-col items-start gap-1 border-l-2 border-pit-border pl-4"
        >
          {LOCALES.map((code) => {
            const active = code === locale;
            const meta = LOCALE_META[code];
            return (
              <button
                key={code}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                onClick={() => choose(code)}
                className={`flex min-h-10 items-center gap-3 px-2.5 py-1 text-left transition-colors ${
                  active
                    ? "bg-pit-signal text-pit-void"
                    : "text-pit-bone/80 hover:text-pit-signal"
                }`}
              >
                <span className="w-7 font-display text-xl uppercase leading-none tracking-wider">
                  {meta.code}
                </span>
                <span className="font-mono text-base font-medium leading-none">{meta.native}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
