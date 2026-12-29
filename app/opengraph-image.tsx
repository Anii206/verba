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
          backgroundColor: "#F6F6F8",
          color: "#11131D",
          padding: "56px 68px",
          border: "14px solid #11131D",
          fontFamily: "sans-serif",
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
                borderRadius: "14px",
                backgroundColor: "#11131D",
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
                color: "#11131D",
              }}
            >
              Verba
            </span>
          </div>

          <div
            style={{
              display: "flex",
              backgroundColor: "#F2F3F6",
              border: "1px solid rgba(17, 19, 29, 0.08)",
              borderRadius: "999px",
              padding: "8px 20px",
              fontSize: "20px",
              fontFamily: "sans-serif",
              fontWeight: 600,
              color: "#11131D",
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
              color: "#11131D",
            }}
          >
            Quote-Verified Client Briefs Without AI Hallucinations.
          </div>
          <div
            style={{
              fontSize: "28px",
              lineHeight: 1.4,
              fontFamily: "sans-serif",
              color: "#6B7280",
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
              backgroundColor: "#ECFDF5",
              color: "#065F46",
              borderRadius: "999px",
              padding: "10px 22px",
            }}
          >
            Verbatim Quote Check
          </div>
          <div
            style={{
              display: "flex",
              backgroundColor: "#FEF9EC",
              color: "#9A6300",
              borderRadius: "999px",
              padding: "10px 22px",
            }}
          >
            Vague Term Scanner
          </div>
          <div
            style={{
              display: "flex",
              backgroundColor: "#11131D",
              color: "#FFFFFF",
              borderRadius: "999px",
              padding: "10px 22px",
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
