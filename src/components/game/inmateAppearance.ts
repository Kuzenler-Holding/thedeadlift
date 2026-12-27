export type InmateBuild = "BROAD" | "AVERAGE" | "SLIM" | "COMPACT";
export type InmateAge = "YOUNG" | "ADULT" | "VETERAN" | "ELDER";
export type InmateHairStyle =
  | "AFRO"
  | "BRAIDS"
  | "HIGH_BUN"
  | "LONG"
  | "BOB"
  | "BUZZ"
  | "BALD"
  | "MOHAWK"
  | "SWEPT"
  | "BEANIE";

export type InmateFacialHair =
  | "NONE"
  | "STUBBLE"
  | "MUSTACHE"
  | "GOATEE"
  | "FULL_BEARD";

export type InmateOutfitStyle =
  | "WORK_JACKET"
  | "SLEEVELESS_VEST"
  | "ROLLED_SLEEVES"
  | "HENLEY"
  | "HEAVY_COAT";

export type InmateAccessory =
  | "NONE"
  | "GLASSES"
  | "EYE_PATCH"
  | "CHEEK_SCAR"
  | "NECK_BANDANA"
  | "CHEST_PATCH";

export interface InmateAppearance {
  id: string;
  label: string;
  skinColor: string;
  skinShadow: string;
  hairColor: string;
  hairStyle: InmateHairStyle;
  facialHair: InmateFacialHair;
  jacketColor: string;
  trimColor: string;
  pantsColor: string;
  outfitStyle: InmateOutfitStyle;
  accessory: InmateAccessory;
  build: InmateBuild;
  age: InmateAge;
  heightScale: number;
  taperedTorso: boolean;
}

/**
 * 12 hand-crafted, diverse, gritty concrete-pit inmate archetypes
 * spanning ethnicities, ages, genders, builds, and weathered prison styles.
 * Strictly muted L4D2 grindhouse palette (zero neon/cyan/purple).
 */
export const INMATE_ARCHETYPES: readonly InmateAppearance[] = [
  {
    id: "OKAFOR",
    label: "BROAD · AFRO · VEST",
    skinColor: "#4f3628",
    skinShadow: "#352218",
    hairColor: "#171614",
    hairStyle: "AFRO",
    facialHair: "GOATEE",
    jacketColor: "#4b4f45",
    trimColor: "#2d3029",
    pantsColor: "#22241f",
    outfitStyle: "SLEEVELESS_VEST",
    accessory: "CHEST_PATCH",
    build: "BROAD",
    age: "VETERAN",
    heightScale: 1.06,
    taperedTorso: false,
  },
  {
    id: "SATO",
    label: "SLIM · HIGH BUN · GLASSES",
    skinColor: "#b89a7e",
    skinShadow: "#8d7158",
    hairColor: "#1a1917",
    hairStyle: "HIGH_BUN",
    facialHair: "NONE",
    jacketColor: "#545952",
    trimColor: "#333730",
    pantsColor: "#242621",
    outfitStyle: "ROLLED_SLEEVES",
    accessory: "GLASSES",
    build: "SLIM",
    age: "ADULT",
    heightScale: 0.96,
    taperedTorso: true,
  },
  {
    id: "VARGAS",
    label: "BRAIDS · BANDANA · JACKET",
    skinColor: "#9c7557",
    skinShadow: "#73523a",
    hairColor: "#211b17",
    hairStyle: "BRAIDS",
    facialHair: "NONE",
    jacketColor: "#5a5244",
    trimColor: "#393329",
    pantsColor: "#26231e",
    outfitStyle: "WORK_JACKET",
    accessory: "NECK_BANDANA",
    build: "AVERAGE",
    age: "YOUNG",
    heightScale: 0.98,
    taperedTorso: true,
  },
  {
    id: "KOWALSKI",
    label: "ELDER · MUSTACHE · COAT",
    skinColor: "#beaa96",
    skinShadow: "#917d6a",
    hairColor: "#9a988f",
    hairStyle: "SWEPT",
    facialHair: "MUSTACHE",
    jacketColor: "#4c4a42",
    trimColor: "#2e2d27",
    pantsColor: "#23221d",
    outfitStyle: "HEAVY_COAT",
    accessory: "CHEEK_SCAR",
    build: "BROAD",
    age: "ELDER",
    heightScale: 1.02,
    taperedTorso: false,
  },
  {
    id: "HARKER",
    label: "ELDER · SILVER BOB · SCAR",
    skinColor: "#b49c87",
    skinShadow: "#866f5c",
    hairColor: "#a8a59c",
    hairStyle: "BOB",
    facialHair: "NONE",
    jacketColor: "#535850",
    trimColor: "#31352f",
    pantsColor: "#242622",
    outfitStyle: "HEAVY_COAT",
    accessory: "CHEEK_SCAR",
    build: "COMPACT",
    age: "ELDER",
    heightScale: 0.94,
    taperedTorso: true,
  },
  {
    id: "MORROW",
    label: "SWEPT · FULL BEARD · HENLEY",
    skinColor: "#7c573f",
    skinShadow: "#573a28",
    hairColor: "#191714",
    hairStyle: "SWEPT",
    facialHair: "FULL_BEARD",
    jacketColor: "#5e5645",
    trimColor: "#3b3529",
    pantsColor: "#27241e",
    outfitStyle: "HENLEY",
    accessory: "NONE",
    build: "AVERAGE",
    age: "ADULT",
    heightScale: 1.03,
    taperedTorso: false,
  },
  {
    id: "CORTES",
    label: "SLIM · LONG HAIR · VEST",
    skinColor: "#a68162",
    skinShadow: "#7c5b41",
    hairColor: "#261d17",
    hairStyle: "LONG",
    facialHair: "NONE",
    jacketColor: "#4c5449",
    trimColor: "#2e332c",
    pantsColor: "#222520",
    outfitStyle: "SLEEVELESS_VEST",
    accessory: "CHEST_PATCH",
    build: "SLIM",
    age: "YOUNG",
    heightScale: 0.97,
    taperedTorso: true,
  },
  {
    id: "DMITRI",
    label: "BROAD · BEANIE · BEARD",
    skinColor: "#baa28c",
    skinShadow: "#8c7560",
    hairColor: "#52463a",
    hairStyle: "BEANIE",
    facialHair: "FULL_BEARD",
    jacketColor: "#464a42",
    trimColor: "#2a2d27",
    pantsColor: "#1f211d",
    outfitStyle: "HEAVY_COAT",
    accessory: "NONE",
    build: "BROAD",
    age: "VETERAN",
    heightScale: 1.06,
    taperedTorso: false,
  },
  {
    id: "NILES",
    label: "BALD · EYE PATCH · VETERAN",
    skinColor: "#614231",
    skinShadow: "#432b1e",
    hairColor: "#292622",
    hairStyle: "BALD",
    facialHair: "STUBBLE",
    jacketColor: "#544c3d",
    trimColor: "#332e24",
    pantsColor: "#24211b",
    outfitStyle: "ROLLED_SLEEVES",
    accessory: "EYE_PATCH",
    build: "AVERAGE",
    age: "VETERAN",
    heightScale: 1.01,
    taperedTorso: false,
  },
  {
    id: "RUIZ",
    label: "YOUNG · MOHAWK · ROLLED",
    skinColor: "#8f694c",
    skinShadow: "#674933",
    hairColor: "#1a1816",
    hairStyle: "MOHAWK",
    facialHair: "STUBBLE",
    jacketColor: "#5b5648",
    trimColor: "#38342b",
    pantsColor: "#25231d",
    outfitStyle: "ROLLED_SLEEVES",
    accessory: "NECK_BANDANA",
    build: "SLIM",
    age: "YOUNG",
    heightScale: 1.0,
    taperedTorso: false,
  },
  {
    id: "BRENNER",
    label: "COMPACT · BUZZ · GLASSES",
    skinColor: "#c2ab96",
    skinShadow: "#96806c",
    hairColor: "#4d3e30",
    hairStyle: "BUZZ",
    facialHair: "NONE",
    jacketColor: "#50554d",
    trimColor: "#30342e",
    pantsColor: "#232521",
    outfitStyle: "HENLEY",
    accessory: "GLASSES",
    build: "COMPACT",
    age: "YOUNG",
    heightScale: 0.95,
    taperedTorso: false,
  },
  {
    id: "AMARA",
    label: "BRAIDS · ELDER · HENLEY",
    skinColor: "#573b2c",
    skinShadow: "#3b261b",
    hairColor: "#7e7b73",
    hairStyle: "HIGH_BUN",
    facialHair: "NONE",
    jacketColor: "#585143",
    trimColor: "#363128",
    pantsColor: "#25221c",
    outfitStyle: "WORK_JACKET",
    accessory: "GLASSES",
    build: "AVERAGE",
    age: "ELDER",
    heightScale: 0.99,
    taperedTorso: true,
  },
] as const;

const SELF_STYLE_STORAGE_KEY = "tdl_self_appearance_idx";

export function getSavedSelfAppearanceIndex(): number | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(SELF_STYLE_STORAGE_KEY);
    if (raw === null) return null;
    const n = Number.parseInt(raw, 10);
    if (Number.isNaN(n) || n < 0 || n >= INMATE_ARCHETYPES.length) return null;
    return n;
  } catch {
    return null;
  }
}

export function setSavedSelfAppearanceIndex(index: number): void {
  if (typeof window === "undefined") return;
  try {
    const normalized =
      ((index % INMATE_ARCHETYPES.length) + INMATE_ARCHETYPES.length) %
      INMATE_ARCHETYPES.length;
    window.localStorage.setItem(SELF_STYLE_STORAGE_KEY, String(normalized));
    window.dispatchEvent(new CustomEvent("tdl:appearance-changed"));
  } catch {
    // ignore storage errors
  }
}

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/**
 * Resolves a deterministic, diverse InmateAppearance for any player or bot.
 * Known bot callsigns map to their curated archetype; self honors saved lobby choice.
 */
export function resolveInmateAppearance(
  nickname: string,
  isSelf: boolean,
  explicitIndex?: number | null
): InmateAppearance {
  if (isSelf) {
    const override =
      explicitIndex !== undefined ? explicitIndex : getSavedSelfAppearanceIndex();
    if (override !== null && override >= 0 && override < INMATE_ARCHETYPES.length) {
      return INMATE_ARCHETYPES[override];
    }
  }

  const key = nickname.trim().toUpperCase();
  const exact = INMATE_ARCHETYPES.find((a) => a.id === key);
  if (exact) return exact;

  const idx = hashString(key || "INMATE") % INMATE_ARCHETYPES.length;
  return INMATE_ARCHETYPES[idx];
}
