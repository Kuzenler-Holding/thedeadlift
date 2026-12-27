export const LOCALES = ["en", "tr", "de", "fr", "es"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";

export const LOCALE_META: Record<Locale, { code: string; native: string; og: string }> = {
  en: { code: "EN", native: "English", og: "en_US" },
  tr: { code: "TR", native: "Türkçe", og: "tr_TR" },
  de: { code: "DE", native: "Deutsch", og: "de_DE" },
  fr: { code: "FR", native: "Français", og: "fr_FR" },
  es: { code: "ES", native: "Español", og: "es_ES" },
};

/** Recursively widen string literals to `string` and readonly arrays to `readonly T[]`. */
export type DeepString<T> = T extends string
  ? string
  : T extends readonly (infer U)[]
    ? readonly DeepString<U>[]
    : T extends object
      ? { readonly [K in keyof T]: DeepString<T[K]> }
      : T;
