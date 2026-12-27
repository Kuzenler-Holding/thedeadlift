import { INMATE_ARCHETYPES, getSavedSelfAppearanceIndex } from "@/components/game/inmateAppearance";

const NAME_KEY = "tdl_name";

export const cleanName = (raw: string) => raw.toUpperCase().replace(/[^\p{L}\p{N} _-]/gu, "").slice(0, 14);

/** The name this person typed last time. Empty = let the pit hand out a nickname. */
export function savedName(): string {
  try {
    return cleanName(window.localStorage.getItem(NAME_KEY) ?? "").trim();
  } catch {
    return "";
  }
}

export function saveName(name: string): void {
  try {
    if (name) window.localStorage.setItem(NAME_KEY, name);
    else window.localStorage.removeItem(NAME_KEY);
  } catch {
    // Storage blocked: they type it again next time
  }
}

export const savedLook = () => getSavedSelfAppearanceIndex() ?? Math.floor(Math.random() * INMATE_ARCHETYPES.length);
