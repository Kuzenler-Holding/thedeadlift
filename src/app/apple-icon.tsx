import { ImageResponse } from "next/og";

export const size = {
  width: 180,
  height: 180,
};

export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "#0C0D0B",
        }}
      >
        <svg
          width="180"
          height="180"
          viewBox="0 0 32 32"
          shapeRendering="crispEdges"
        >
          <rect x="0" y="0" width="32" height="32" fill="#0C0D0B" />
          <rect
            x="1"
            y="1"
            width="30"
            height="30"
            fill="none"
            stroke="#2C3028"
            strokeWidth="2"
          />
          <rect x="2" y="2" width="6" height="28" fill="#161814" />
          <rect x="24" y="2" width="6" height="28" fill="#161814" />
          <rect x="8" y="2" width="1" height="28" fill="#2C3028" />
          <rect x="23" y="2" width="1" height="28" fill="#2C3028" />
          <rect x="2" y="9" width="6" height="1" fill="#858479" />
          <rect x="24" y="9" width="6" height="1" fill="#858479" />
          <rect x="2" y="17" width="6" height="1" fill="#858479" />
          <rect x="24" y="17" width="6" height="1" fill="#858479" />
          <rect x="2" y="25" width="6" height="1" fill="#858479" />
          <rect x="24" y="25" width="6" height="1" fill="#858479" />
          <rect x="26" y="4" width="2" height="2" fill="#C62828" />
          <rect x="15" y="2" width="2" height="14" fill="#858479" />
          <rect x="15" y="21" width="2" height="9" fill="#2C3028" />
          <rect x="12" y="13" width="8" height="2" fill="#E4E0D3" />
          <rect x="10" y="16" width="12" height="4" fill="#B8C94A" />
          <rect x="10" y="19" width="12" height="1" fill="#E4E0D3" />
          <polygon points="13,22 19,22 16,26" fill="#B8C94A" />
        </svg>
      </div>
    ),
    {
      ...size,
    }
  );
}
