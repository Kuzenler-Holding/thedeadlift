import { GAME_TITLE } from "@/config/game";

export const SITE_DESCRIPTION =
  "Food goes down, people go up. Share the slab by day, ride the lift by night. If it is too heavy, somebody comes off. A browser game of hunger and blame for 4 to 12 players.";

export const SITE_KEYWORDS = [
  GAME_TITLE,
  "multiplayer social deduction game",
  "browser survival game",
  "vertical prison game",
  "hidden traitor game",
  "real-time multiplayer game",
  "concrete pit survival",
  "çok oyunculu hayatta kalma oyunu",
  "sosyal çıkarım oyunu",
  "tarayıcı oyunu",
  "Social-Deduction-Spiel",
  "Browsergame Multiplayer",
  "jeu de déduction sociale",
  "jeu multijoueur navigateur",
  "juego de deducción social",
  "juego multijugador navegador",
];

function normalizeUrl(raw: string | undefined): URL | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const candidate =
    trimmed.startsWith("http://") || trimmed.startsWith("https://")
      ? trimmed
      : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function getSiteUrl(): URL {
  return (
    normalizeUrl(process.env.NEXT_PUBLIC_APP_URL) ??
    normalizeUrl(process.env.VERCEL_PROJECT_PRODUCTION_URL) ??
    normalizeUrl(process.env.VERCEL_URL) ??
    new URL("http://localhost:3000")
  );
}
