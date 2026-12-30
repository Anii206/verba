import { ImageResponse } from "next/og";

export const alt =
  "Verba — Turn Messy Client Chats Into Quote-Backed Project Briefs";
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
          backgroundColor: "#0E1018",
          backgroundImage:
            "linear-gradient(145deg, #090A0F 0%, #0E1018 55%, #161926 100%)",
          color: "#FFFFFF",
          padding: "56px 68px",
          border: "1px solid rgba(255, 255, 255, 0.12)",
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
                backgroundColor: "#FFFFFF",
                color: "#0E1018",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "28px",
                fontWeight: 700,
              }}
            >
              V
            </div>
            <div
              style={{
                display: "flex",
                alignItems: "baseline",
                gap: "10px",
              }}
            >
              <span
                style={{
                  fontSize: "34px",
                  fontWeight: 700,
                  color: "#FFFFFF",
                }}
              >
                Verba
              </span>
              <span
                style={{
                  width: "10px",
                  height: "10px",
                  borderRadius: "999px",
                  backgroundColor: "#F5A623",
                }}
              />
              <span
                style={{
                  fontSize: "28px",
                  fontWeight: 400,
                  color: "#9CA3AF",
                }}
              >
                Briefs
              </span>
            </div>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "10px",
              backgroundColor: "rgba(255, 255, 255, 0.08)",
              border: "1px solid rgba(255, 255, 255, 0.16)",
              borderRadius: "999px",
              padding: "10px 22px",
              fontSize: "20px",
              fontWeight: 600,
              color: "#E5E7EB",
            }}
          >
            <span
              style={{
                width: "10px",
                height: "10px",
                borderRadius: "999px",
                backgroundColor: "#22C55E",
              }}
            />
            <span>Private · Zero Server Storage</span>
          </div>
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "22px",
            maxWidth: "980px",
          }}
        >
          <div
            style={{
              fontSize: "60px",
              fontWeight: 700,
              lineHeight: 1.12,
              letterSpacing: "-0.02em",
              color: "#FFFFFF",
            }}
          >
            Turn Messy Client Chats Into Quote-Backed Project Briefs.
          </div>
          <div
            style={{
              fontSize: "27px",
              lineHeight: 1.42,
              color: "#9CA3AF",
            }}
          >
            Confirmed scope linked to exact words, missing details turned into
            questions, and AI fabrications blocked locally before delivery.
          </div>
        </div>

        <div
          style={{
            display: "flex",
            gap: "16px",
            fontSize: "20px",
            fontWeight: 600,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "10px",
              backgroundColor: "rgba(255, 255, 255, 0.09)",
              border: "1px solid rgba(255, 255, 255, 0.16)",
              color: "#FFFFFF",
              borderRadius: "999px",
              padding: "11px 22px",
            }}
          >
            <span
              style={{
                width: "9px",
                height: "9px",
                borderRadius: "999px",
                backgroundColor: "#F5A623",
              }}
            />
            <span>Runs Locally in Rust/WASM</span>
          </div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "10px",
              backgroundColor: "rgba(34, 197, 94, 0.14)",
              border: "1px solid rgba(34, 197, 94, 0.35)",
              color: "#DCFCE7",
              borderRadius: "999px",
              padding: "11px 22px",
            }}
          >
            <span>PII Shield</span>
          </div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "10px",
              backgroundColor: "#FFFFFF",
              color: "#0E1018",
              borderRadius: "999px",
              padding: "11px 22px",
            }}
          >
            <span>SHA-256 Sealed</span>
          </div>
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}
