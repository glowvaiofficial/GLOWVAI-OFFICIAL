import { ImageResponse } from "next/og";
import { BRAND_NAME } from "@/config/site";

export const dynamic = "force-static";
export const alt = "GLOW VAI: skincare that starts with a face scan";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

export default async function Image() {
  return new ImageResponse(
    (
      <div
        style={{
          height: "100%",
          width: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          backgroundColor: "#F6F8FC",
          padding: "64px 72px",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", maxWidth: 640 }}>
          <div style={{ display: "flex", fontSize: 40, fontWeight: 800, color: "#0057FB", letterSpacing: "-0.02em", marginBottom: 40 }}>{BRAND_NAME}</div>
          <div style={{ display: "flex", flexDirection: "column", fontSize: 88, fontWeight: 800, lineHeight: 1.02, color: "#10182C", letterSpacing: "-0.04em" }}>
            <div style={{ display: "flex" }}>Your skin,</div>
            <div style={{ display: "flex" }}>
              read by<span style={{ color: "#0057FB", marginLeft: 22 }}>AI.</span>
            </div>
          </div>
          <div style={{ marginTop: 32, fontSize: 30, color: "#44506B", lineHeight: 1.4 }}>
            Free 30-second face scan. Matched routine in about 15 minutes in Vijayawada.
          </div>
        </div>

        {/* The Glow Ring around a drawn face, as on the home page. */}
        <svg width="420" height="420" viewBox="-150 -150 300 300">
          <circle r="146" fill="none" stroke="#0057FB" strokeOpacity="0.35" strokeWidth="6" strokeDasharray="1.5 8.69" />
          <circle r="126" fill="#FFFFFF" stroke="#0057FB" strokeWidth="4" />
          <path d="M0 -94 C50 -94 70 -56 70 -8 C70 48 34 96 0 96 C-34 96 -70 48 -70 -8 C-70 -56 -50 -94 0 -94 Z" fill="none" stroke="#0A2E8A" strokeWidth="2.5" />
          <path d="M-46 -30 Q-28 -42 -10 -31 M10 -31 Q28 -42 46 -30 M-42 -16 Q-28 -8 -14 -16 M14 -16 Q28 -8 42 -16 M-2 -18 L-8 24 Q0 32 10 25 M-24 50 Q-8 42 0 47 Q8 42 24 50 Q0 66 -24 50" fill="none" stroke="#0A2E8A" strokeWidth="2.5" strokeLinecap="round" />
          <path d="M-96 8 L96 8" stroke="#0057FB" strokeWidth="4" strokeLinecap="round" />
        </svg>
      </div>
    ),
    {
      ...size,
    }
  );
}
