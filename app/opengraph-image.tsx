import { ImageResponse } from "next/og";

export const alt = "Verba — Quote-Verified Client Briefs";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

export default function Image() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: "#F5F7FB",
          color: "#101B2D",
          padding: "56px 68px",
          border: "14px solid #101B2D",
          fontFamily: "Georgia, serif",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "16px",
            }}
          >
            <div
              style={{
                width: "52px",
                height: "52px",
                borderRadius: "12px",
                backgroundColor: "#101B2D",
                color: "#FFFFFF",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "28px",
                fontWeight: 700,
              }}
            >
              V
            </div>
            <span
              style={{
                fontSize: "30px",
                fontWeight: 700,
                color: "#101B2D",
              }}
            >
              Verba
            </span>
          </div>

          <div
            style={{
              display: "flex",
              backgroundColor: "#FFFFFF",
              border: "2px solid #E2E8F0",
              borderRadius: "999px",
              padding: "8px 20px",
              fontSize: "20px",
              fontFamily: "sans-serif",
              fontWeight: 600,
              color: "#2563EB",
            }}
          >
            Rust/WASM Quote Guardrail
          </div>
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "20px",
            maxWidth: "960px",
          }}
        >
          <div
            style={{
              fontSize: "62px",
              fontWeight: 700,
              lineHeight: 1.12,
              color: "#101B2D",
            }}
          >
            Quote-Verified Client Briefs Without AI Hallucinations.
          </div>
          <div
            style={{
              fontSize: "28px",
              lineHeight: 1.4,
              fontFamily: "sans-serif",
              color: "#475569",
            }}
          >
            Deterministic UTF-16 span grounding, subjective term flagging, and
            one-click WhatsApp, Email, and Markdown exports.
          </div>
        </div>

        <div
          style={{
            display: "flex",
            gap: "18px",
            fontFamily: "sans-serif",
            fontSize: "20px",
            fontWeight: 600,
          }}
        >
          <div
            style={{
              display: "flex",
              backgroundColor: "#ECFDF8",
              color: "#0B6E5B",
              border: "1px solid #99E9D5",
              borderRadius: "10px",
              padding: "10px 18px",
            }}
          >
            Verbatim Quote Check
          </div>
          <div
            style={{
              display: "flex",
              backgroundColor: "#FFFBEB",
              color: "#B45309",
              border: "1px solid #FCD34D",
              borderRadius: "10px",
              padding: "10px 18px",
            }}
          >
            Vague Term Scanner
          </div>
          <div
            style={{
              display: "flex",
              backgroundColor: "#EFF6FF",
              color: "#1D4ED8",
              border: "1px solid #BFDBFE",
              borderRadius: "10px",
              padding: "10px 18px",
            }}
          >
            Readiness Scoring
          </div>
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}
