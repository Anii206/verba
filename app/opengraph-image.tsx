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
          backgroundColor: "#F6F1E9",
          color: "#1F1B18",
          padding: "56px 68px",
          border: "14px solid #5B1A24",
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
                backgroundColor: "#5B1A24",
                color: "#F6F1E9",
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
                color: "#3E1018",
              }}
            >
              Verba
            </span>
          </div>

          <div
            style={{
              display: "flex",
              backgroundColor: "#EFE7DA",
              border: "2px solid #DFD3C0",
              borderRadius: "999px",
              padding: "8px 20px",
              fontSize: "20px",
              fontFamily: "sans-serif",
              fontWeight: 600,
              color: "#5B1A24",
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
              color: "#3E1018",
            }}
          >
            Quote-Verified Client Briefs Without AI Hallucinations.
          </div>
          <div
            style={{
              fontSize: "28px",
              lineHeight: 1.4,
              fontFamily: "sans-serif",
              color: "#62564E",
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
              backgroundColor: "#E7F2EB",
              color: "#184B2E",
              borderRadius: "10px",
              padding: "10px 18px",
            }}
          >
            Verbatim Quote Check
          </div>
          <div
            style={{
              display: "flex",
              backgroundColor: "#FDF1DC",
              color: "#8A4B08",
              borderRadius: "10px",
              padding: "10px 18px",
            }}
          >
            Vague Term Scanner
          </div>
          <div
            style={{
              display: "flex",
              backgroundColor: "#F7EAEC",
              color: "#5B1A24",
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
