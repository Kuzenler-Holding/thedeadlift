import { OG_ALT, renderOgCard } from "@/lib/ogCard";

export const alt = OG_ALT;
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

export default async function OpenGraphImage() {
  return renderOgCard();
}
