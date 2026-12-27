import { GAME_TITLE } from "@/config/game";

export const SITE_DESCRIPTION =
  "Real-time multiplayer vertical concrete prison survival game. Two inmates per floor, one descending ration slab, hidden alignments, shaft pacts, and nightly blackouts.";

export const SITE_KEYWORDS = [
  GAME_TITLE,
  "multiplayer social deduction game",
  "browser survival game",
  "vertical prison game",
  "hidden alignment game",
  "real-time multiplayer game",
  "concrete pit survival",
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
