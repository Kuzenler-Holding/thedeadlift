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
  | "BEANIE"
  | "DREADS"
  | "CURLS"
  | "HOOD"
  | "HEADSCARF"
  | "PONYTAIL"
  | "HORSESHOE"
  | "CAP"
  | "BANDAGE";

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
  | "HEAVY_COAT"
  | "OVERALLS"
  | "BLANKET"
  | "STRIPES"
  | "ROBE";

export type InmateAccessory =
  | "NONE"
  | "GLASSES"
  | "EYE_PATCH"
  | "CHEEK_SCAR"
  | "NECK_BANDANA"
  | "CHEST_PATCH"
  | "PLASTER"
  | "TOWEL";

/** How somebody goes over the edge. It hangs on the body they picked, so it never tells what they were. */
export type InmateExit = "FLAIL" | "SALUTE" | "DIVE" | "BOMB" | "REACH" | "FOLDED" | "SWIM" | "RUN";

export interface InmateAppearance {
  id: string;
  skinColor: string;
  skinShadow: string;
  hairColor: string;
  hairStyle: InmateHairStyle;
  facialHair: InmateFacialHair;
  jacketColor: string;
  trimColor: string;
  pantsColor: string;
  outfitStyle: InmateOutfitStyle;
  /** Beanie, cap or headscarf. */
  hatColor?: string;
  accessory: InmateAccessory;
  build: InmateBuild;
  age: InmateAge;
  heightScale: number;
  taperedTorso: boolean;
  exit: InmateExit;
}

/**
 * Hand-crafted, diverse, gritty concrete-pit inmates, as many as RULES.LOOKS says,
 * spanning ethnicities, ages, genders, builds, and weathered prison styles.
 * Strictly muted L4D2 grindhouse palette (zero neon/cyan/purple).
 */
export const INMATE_ARCHETYPES: readonly InmateAppearance[] = [
  {
    id: "OKAFOR",
    skinColor: "#4f3628",
    skinShadow: "#352218",
    hairColor: "#171614",
    hairStyle: "AFRO",
    facialHair: "GOATEE",
    jacketColor: "#5d6640",
    trimColor: "#343a24",
    pantsColor: "#24261f",
    outfitStyle: "SLEEVELESS_VEST",
    accessory: "CHEST_PATCH",
    build: "BROAD",
    age: "VETERAN",
    heightScale: 1.06,
    taperedTorso: false,
    exit: "SALUTE",
  },
  {
    id: "SATO",
    skinColor: "#b89a7e",
    skinShadow: "#8d7158",
    hairColor: "#1a1917",
    hairStyle: "HIGH_BUN",
    facialHair: "NONE",
    jacketColor: "#8d8771",
    trimColor: "#5b5644",
    pantsColor: "#2a2b26",
    outfitStyle: "ROLLED_SLEEVES",
    accessory: "GLASSES",
    build: "SLIM",
    age: "ADULT",
    heightScale: 0.96,
    taperedTorso: true,
    exit: "REACH",
  },
  {
    id: "VARGAS",
    skinColor: "#9c7557",
    skinShadow: "#73523a",
    hairColor: "#211b17",
    hairStyle: "BRAIDS",
    facialHair: "NONE",
    jacketColor: "#874c2b",
    trimColor: "#4f2c19",
    pantsColor: "#29241d",
    outfitStyle: "WORK_JACKET",
    accessory: "NECK_BANDANA",
    build: "AVERAGE",
    age: "YOUNG",
    heightScale: 0.98,
    taperedTorso: true,
    exit: "DIVE",
  },
  {
    id: "KOWALSKI",
    skinColor: "#beaa96",
    skinShadow: "#917d6a",
    hairColor: "#9a988f",
    hairStyle: "SWEPT",
    facialHair: "MUSTACHE",
    jacketColor: "#43453f",
    trimColor: "#25261f",
    pantsColor: "#24231d",
    outfitStyle: "HEAVY_COAT",
    accessory: "CHEEK_SCAR",
    build: "BROAD",
    age: "ELDER",
    heightScale: 1.02,
    taperedTorso: false,
    exit: "FOLDED",
  },
  {
    id: "HARKER",
    skinColor: "#b49c87",
    skinShadow: "#866f5c",
    hairColor: "#a8a59c",
    hairStyle: "BOB",
    facialHair: "NONE",
    jacketColor: "#8a7137",
    trimColor: "#544420",
    pantsColor: "#25241f",
    outfitStyle: "HEAVY_COAT",
    accessory: "CHEEK_SCAR",
    build: "COMPACT",
    age: "ELDER",
    heightScale: 0.94,
    taperedTorso: true,
    exit: "FLAIL",
  },
  {
    id: "MORROW",
    skinColor: "#7c573f",
    skinShadow: "#573a28",
    hairColor: "#191714",
    hairStyle: "SWEPT",
    facialHair: "FULL_BEARD",
    jacketColor: "#6f3a31",
    trimColor: "#40201a",
    pantsColor: "#27241e",
    outfitStyle: "HENLEY",
    accessory: "NONE",
    build: "AVERAGE",
    age: "ADULT",
    heightScale: 1.03,
    taperedTorso: false,
    exit: "SWIM",
  },
  {
    id: "CORTES",
    skinColor: "#a68162",
    skinShadow: "#7c5b41",
    hairColor: "#261d17",
    hairStyle: "LONG",
    facialHair: "NONE",
    jacketColor: "#77794f",
    trimColor: "#45472c",
    pantsColor: "#23251f",
    outfitStyle: "SLEEVELESS_VEST",
    accessory: "CHEST_PATCH",
    build: "SLIM",
    age: "YOUNG",
    heightScale: 0.97,
    taperedTorso: true,
    exit: "RUN",
  },
  {
    id: "DMITRI",
    skinColor: "#baa28c",
    skinShadow: "#8c7560",
    hairColor: "#52463a",
    hairStyle: "BEANIE",
    facialHair: "FULL_BEARD",
    jacketColor: "#4a5452",
    trimColor: "#2a302e",
    pantsColor: "#1f211d",
    outfitStyle: "HEAVY_COAT",
    accessory: "NONE",
    build: "BROAD",
    age: "VETERAN",
    heightScale: 1.06,
    taperedTorso: false,
    exit: "BOMB",
  },
  {
    id: "NILES",
    skinColor: "#614231",
    skinShadow: "#432b1e",
    hairColor: "#292622",
    hairStyle: "BALD",
    facialHair: "STUBBLE",
    jacketColor: "#a08a5e",
    trimColor: "#60512f",
    pantsColor: "#28241b",
    outfitStyle: "ROLLED_SLEEVES",
    accessory: "EYE_PATCH",
    build: "AVERAGE",
    age: "VETERAN",
    heightScale: 1.01,
    taperedTorso: false,
    exit: "FOLDED",
  },
  {
    id: "RUIZ",
    skinColor: "#8f694c",
    skinShadow: "#674933",
    hairColor: "#1a1816",
    hairStyle: "MOHAWK",
    facialHair: "STUBBLE",
    jacketColor: "#94452e",
    trimColor: "#56261a",
    pantsColor: "#25231d",
    outfitStyle: "ROLLED_SLEEVES",
    accessory: "NECK_BANDANA",
    build: "SLIM",
    age: "YOUNG",
    heightScale: 1.0,
    taperedTorso: false,
    exit: "DIVE",
  },
  {
    id: "BRENNER",
    skinColor: "#c2ab96",
    skinShadow: "#96806c",
    hairColor: "#4d3e30",
    hairStyle: "BUZZ",
    facialHair: "NONE",
    jacketColor: "#6c7a68",
    trimColor: "#3e473b",
    pantsColor: "#232521",
    outfitStyle: "HENLEY",
    accessory: "GLASSES",
    build: "COMPACT",
    age: "YOUNG",
    heightScale: 0.95,
    taperedTorso: false,
    exit: "RUN",
  },
  {
    id: "AMARA",
    skinColor: "#573b2c",
    skinShadow: "#3b261b",
    hairColor: "#7e7b73",
    hairStyle: "HIGH_BUN",
    facialHair: "NONE",
    jacketColor: "#7a5a47",
    trimColor: "#46342a",
    pantsColor: "#25221c",
    outfitStyle: "WORK_JACKET",
    accessory: "GLASSES",
    build: "AVERAGE",
    age: "ELDER",
    heightScale: 0.99,
    taperedTorso: true,
    exit: "REACH",
  },
  {
    id: "PETRA",
    skinColor: "#ad9079",
    skinShadow: "#816853",
    hairColor: "#6d685e",
    hairStyle: "HEADSCARF",
    facialHair: "NONE",
    jacketColor: "#6e6a5c",
    trimColor: "#3f3c33",
    pantsColor: "#2a2722",
    outfitStyle: "BLANKET",
    hatColor: "#83392a",
    accessory: "NONE",
    build: "COMPACT",
    age: "ELDER",
    heightScale: 0.93,
    taperedTorso: false,
    exit: "REACH",
  },
  {
    id: "JONAS",
    skinColor: "#5b3f2f",
    skinShadow: "#3e291d",
    hairColor: "#1d1915",
    hairStyle: "DREADS",
    facialHair: "STUBBLE",
    jacketColor: "#b3ab94",
    trimColor: "#3b3a33",
    pantsColor: "#2c2b26",
    outfitStyle: "STRIPES",
    accessory: "NONE",
    build: "SLIM",
    age: "ADULT",
    heightScale: 1.08,
    taperedTorso: false,
    exit: "SWIM",
  },
  {
    id: "MILO",
    skinColor: "#b3957c",
    skinShadow: "#876d57",
    hairColor: "#2c241d",
    hairStyle: "HOOD",
    facialHair: "STUBBLE",
    jacketColor: "#3f4a3a",
    trimColor: "#262d23",
    pantsColor: "#26251f",
    outfitStyle: "HENLEY",
    accessory: "NONE",
    build: "AVERAGE",
    age: "YOUNG",
    heightScale: 0.98,
    taperedTorso: false,
    exit: "FLAIL",
  },
  {
    id: "ROSA",
    skinColor: "#94694c",
    skinShadow: "#6a4833",
    hairColor: "#2a1b14",
    hairStyle: "CURLS",
    facialHair: "NONE",
    jacketColor: "#a5852f",
    trimColor: "#4b4a3c",
    pantsColor: "#4b4a3c",
    outfitStyle: "OVERALLS",
    accessory: "NONE",
    build: "BROAD",
    age: "ADULT",
    heightScale: 0.97,
    taperedTorso: false,
    exit: "BOMB",
  },
  {
    id: "GRIGOR",
    skinColor: "#c0a48e",
    skinShadow: "#927560",
    hairColor: "#8f8a7e",
    hairStyle: "HORSESHOE",
    facialHair: "MUSTACHE",
    jacketColor: "#7b2f27",
    trimColor: "#c3baa2",
    pantsColor: "#35302a",
    outfitStyle: "ROBE",
    accessory: "NONE",
    build: "BROAD",
    age: "ELDER",
    heightScale: 1.0,
    taperedTorso: false,
    exit: "FOLDED",
  },
  {
    id: "TESS",
    skinColor: "#c1a78f",
    skinShadow: "#957a64",
    hairColor: "#7a4526",
    hairStyle: "PONYTAIL",
    facialHair: "NONE",
    jacketColor: "#8b8f7c",
    trimColor: "#3d423a",
    pantsColor: "#3d423a",
    outfitStyle: "OVERALLS",
    accessory: "PLASTER",
    build: "SLIM",
    age: "YOUNG",
    heightScale: 0.95,
    taperedTorso: true,
    exit: "RUN",
  },
  {
    id: "BOONE",
    skinColor: "#b8977b",
    skinShadow: "#8a6c54",
    hairColor: "#6a4a30",
    hairStyle: "CAP",
    facialHair: "FULL_BEARD",
    jacketColor: "#59402e",
    trimColor: "#33241a",
    pantsColor: "#22231f",
    outfitStyle: "WORK_JACKET",
    hatColor: "#5f6646",
    accessory: "NONE",
    build: "BROAD",
    age: "VETERAN",
    heightScale: 1.07,
    taperedTorso: false,
    exit: "SALUTE",
  },
  {
    id: "IDRIS",
    skinColor: "#6d4a36",
    skinShadow: "#4b3123",
    hairColor: "#1b1815",
    hairStyle: "BANDAGE",
    facialHair: "GOATEE",
    jacketColor: "#c0b69c",
    trimColor: "#7c745f",
    pantsColor: "#2b2a25",
    outfitStyle: "SLEEVELESS_VEST",
    accessory: "TOWEL",
    build: "AVERAGE",
    age: "ADULT",
    heightScale: 1.04,
    taperedTorso: false,
    exit: "DIVE",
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
