import { ImageResponse } from "next/og";
import { GAME_SUBTITLE, GAME_TITLE } from "@/config/game";

export const OG_SIZE = {
  width: 1200,
  height: 630,
} as const;

export const OG_ALT = `${GAME_TITLE} — ${GAME_SUBTITLE}`;

type OgFont = {
  name: string;
  data: ArrayBuffer;
  style: "normal";
  weight: 400 | 500 | 700;
};

// Satori needs TTF/OTF buffers; legacy Safari UA causes Google Fonts to serve TTF.
async function fetchGoogleFontTtf(
  familyQuery: string,
  name: string,
  weight: 400 | 500 | 700
): Promise<OgFont | null> {
  try {
    const cssRes = await fetch(
      `https://fonts.googleapis.com/css2?family=${familyQuery}&display=swap`,
      {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Macintosh; U; Intel Mac OS X 10_6_8; de-at) AppleWebKit/533.21.1",
        },
        signal: AbortSignal.timeout(4000),
      }
    );
    if (!cssRes.ok) return null;
    const css = await cssRes.text();
    const match = css.match(/src:\s*url\(([^)]+\.(?:ttf|otf))\)/i);
    if (!match?.[1]) return null;
    const fontRes = await fetch(match[1], {
      signal: AbortSignal.timeout(4000),
    });
    if (!fontRes.ok) return null;
    return {
      name,
      data: await fontRes.arrayBuffer(),
      style: "normal",
      weight,
    };
  } catch {
    return null;
  }
}

async function loadOgFonts(): Promise<OgFont[]> {
  const results = await Promise.all([
    fetchGoogleFontTtf("Anton", "Anton", 400),
    fetchGoogleFontTtf("IBM+Plex+Mono:wght@500", "IBM Plex Mono", 500),
    fetchGoogleFontTtf("IBM+Plex+Mono:wght@700", "IBM Plex Mono", 700),
  ]);
  return results.filter((font): font is OgFont => font !== null);
}

function ShaftSchematicSvg() {
  const cx = 190;
  const cy = 190;
  const plateRingR = 122;
  const drinkRingR = 46;

  const plates = Array.from({ length: 8 }, (_, i) => {
    const angle = (-90 + i * 45) * (Math.PI / 180);
    return {
      x: cx + Math.cos(angle) * plateRingR,
      y: cy + Math.sin(angle) * plateRingR,
      isSelf: i === 4,
    };
  });

  const drinks = [
    {
      x: cx + Math.cos(-Math.PI / 2) * drinkRingR,
      y: cy + Math.sin(-Math.PI / 2) * drinkRingR,
    },
    {
      x: cx + Math.cos(Math.PI / 6) * drinkRingR,
      y: cy + Math.sin(Math.PI / 6) * drinkRingR,
    },
    {
      x: cx + Math.cos((5 * Math.PI) / 6) * drinkRingR,
      y: cy + Math.sin((5 * Math.PI) / 6) * drinkRingR,
    },
  ];

  return (
    <svg width="380" height="380" viewBox="0 0 380 380">
      {/* Concrete housing perimeter */}
      <rect
        x="10"
        y="10"
        width="360"
        height="360"
        fill="#121410"
        stroke="#2C3028"
        strokeWidth="2"
      />
      {/* Sensor pip */}
      <rect x="342" y="26" width="12" height="12" fill="#C62828" />
      <rect x="26" y="26" width="28" height="4" fill="#858479" />
      <rect x="26" y="36" width="14" height="4" fill="#5A5E52" />

      {/* Outer shaft cutout */}
      <circle
        cx={cx}
        cy={cy}
        r="160"
        fill="#0C0D0B"
        stroke="#2C3028"
        strokeWidth="2"
      />
      {/* Guide cables */}
      <line x1={cx} y1="10" x2={cx} y2="42" stroke="#858479" strokeWidth="2" />
      <line
        x1={cx}
        y1="338"
        x2={cx}
        y2="370"
        stroke="#858479"
        strokeWidth="2"
      />
      <line x1="10" y1={cy} x2="42" y2={cy} stroke="#858479" strokeWidth="2" />
      <line
        x1="338"
        y1={cy}
        x2="370"
        y2={cy}
        stroke="#858479"
        strokeWidth="2"
      />

      {/* Steel ration platform */}
      <circle
        cx={cx}
        cy={cy}
        r="146"
        fill="#161814"
        stroke="#3D4338"
        strokeWidth="3"
      />
      <circle
        cx={cx}
        cy={cy}
        r={plateRingR}
        fill="none"
        stroke="#2C3028"
        strokeWidth="1.5"
        strokeDasharray="6 8"
      />
      <circle
        cx={cx}
        cy={cy}
        r="70"
        fill="#11130F"
        stroke="#3D3828"
        strokeWidth="1.5"
      />

      {/* Outer personal plates */}
      {plates.map((p, idx) => (
        <g key={idx}>
          {p.isSelf ? (
            <circle
              cx={p.x}
              cy={p.y}
              r="28"
              fill="none"
              stroke="#B8C94A"
              strokeWidth="2"
              strokeDasharray="5 4"
            />
          ) : null}
          <circle
            cx={p.x}
            cy={p.y}
            r="20"
            fill={p.isSelf ? "#262D16" : "#22251E"}
            stroke={p.isSelf ? "#B8C94A" : "#858479"}
            strokeWidth={p.isSelf ? "3" : "2"}
          />
          <circle
            cx={p.x}
            cy={p.y}
            r={p.isSelf ? "7" : "5"}
            fill={p.isSelf ? "#B8C94A" : "#5D6158"}
          />
        </g>
      ))}

      {/* Inner shared drink carafes */}
      {drinks.map((d, idx) => (
        <g key={idx}>
          <circle
            cx={d.x}
            cy={d.y}
            r="13"
            fill="#2B2412"
            stroke="#D4A72C"
            strokeWidth="2.5"
          />
          <circle cx={d.x} cy={d.y} r="4" fill="#D4A72C" />
        </g>
      ))}

      {/* Center bolt */}
      <circle
        cx={cx}
        cy={cy}
        r="6"
        fill="#0C0D0B"
        stroke="#858479"
        strokeWidth="2"
      />
    </svg>
  );
}

export async function renderOgCard(): Promise<ImageResponse> {
  const fonts = await loadOgFonts();
  const hasAnton = fonts.some((f) => f.name === "Anton");
  const hasMono = fonts.some((f) => f.name === "IBM Plex Mono");
  const displayFont = hasAnton ? "Anton, sans-serif" : "sans-serif";
  const monoFont = hasMono ? "'IBM Plex Mono', monospace" : "monospace";

  return new ImageResponse(
    (
      <div
        style={{
          width: "1200px",
          height: "630px",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: "#0C0D0B",
          color: "#E4E0D3",
          padding: "36px",
          position: "relative",
          fontFamily: monoFont,
        }}
      >
        {/* Outer architectural concrete border */}
        <div
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            border: "1px solid #2C3028",
            backgroundColor: "#111310",
            padding: "46px 52px",
            position: "relative",
          }}
        >
          {/* Corner bracket markers */}
          <div
            style={{
              position: "absolute",
              top: "-1px",
              left: "-1px",
              width: "22px",
              height: "22px",
              borderTop: "3px solid #B8C94A",
              borderLeft: "3px solid #B8C94A",
              display: "flex",
            }}
          />
          <div
            style={{
              position: "absolute",
              top: "-1px",
              right: "-1px",
              width: "22px",
              height: "22px",
              borderTop: "3px solid #B8C94A",
              borderRight: "3px solid #B8C94A",
              display: "flex",
            }}
          />
          <div
            style={{
              position: "absolute",
              bottom: "-1px",
              left: "-1px",
              width: "22px",
              height: "22px",
              borderBottom: "3px solid #B8C94A",
              borderLeft: "3px solid #B8C94A",
              display: "flex",
            }}
          />
          <div
            style={{
              position: "absolute",
              bottom: "-1px",
              right: "-1px",
              width: "22px",
              height: "22px",
              borderBottom: "3px solid #B8C94A",
              borderRight: "3px solid #B8C94A",
              display: "flex",
            }}
          />

          {/* Top eyebrow bar */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              borderBottom: "1px solid #2C3028",
              paddingBottom: "18px",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
              <div
                style={{
                  width: "12px",
                  height: "12px",
                  backgroundColor: "#B8C94A",
                  display: "flex",
                }}
              />
              <span
                style={{
                  fontSize: "16px",
                  fontWeight: 700,
                  letterSpacing: "0.24em",
                  color: "#B8C94A",
                }}
              >
                VERTICAL CONCRETE PIT
              </span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <div
                style={{
                  width: "10px",
                  height: "10px",
                  backgroundColor: "#C62828",
                  display: "flex",
                }}
              />
              <span
                style={{
                  fontSize: "14px",
                  fontWeight: 700,
                  letterSpacing: "0.2em",
                  color: "#E4E0D3",
                }}
              >
                LIVE MULTIPLAYER
              </span>
            </div>
          </div>

          {/* Center split: Title left, Shaft Schematic right */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "44px",
              flex: 1,
              paddingTop: "20px",
              paddingBottom: "20px",
            }}
          >
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                justifyContent: "center",
                flex: 1,
                gap: "20px",
              }}
            >
              <div
                style={{
                  fontFamily: displayFont,
                  fontSize: "108px",
                  lineHeight: 0.92,
                  letterSpacing: "0.02em",
                  color: "#E4E0D3",
                  textTransform: "uppercase",
                  display: "flex",
                }}
              >
                {GAME_TITLE.toUpperCase()}
              </div>

              <div
                style={{
                  width: "180px",
                  height: "6px",
                  backgroundColor: "#B8C94A",
                  display: "flex",
                }}
              />

              <div
                style={{
                  fontSize: "21px",
                  lineHeight: 1.45,
                  color: "#E4E0D3",
                  maxWidth: "520px",
                  display: "flex",
                }}
              >
                Two inmates per floor. One descending ration slab. Keep the code,
                forge shaft pacts, or starve in the dark.
              </div>
            </div>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <ShaftSchematicSvg />
            </div>
          </div>

          {/* Bottom telemetry strip */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              borderTop: "1px solid #2C3028",
              paddingTop: "18px",
              fontSize: "14px",
              fontWeight: 700,
              letterSpacing: "0.18em",
              color: "#858479",
            }}
          >
            <span style={{ color: "#E4E0D3" }}>2 INMATES / FLOOR</span>
            <span style={{ color: "#2C3028" }}>{"//"}</span>
            <span style={{ color: "#B8C94A" }}>ORDER VS. RAVAGERS</span>
            <span style={{ color: "#2C3028" }}>{"//"}</span>
            <span style={{ color: "#D4A72C" }}>DESCENDING SLAB</span>
            <span style={{ color: "#2C3028" }}>{"//"}</span>
            <span style={{ color: "#E4E0D3" }}>BROWSER MULTIPLAYER</span>
          </div>
        </div>
      </div>
    ),
    {
      ...OG_SIZE,
      ...(fonts.length > 0 ? { fonts } : {}),
    }
  );
}
