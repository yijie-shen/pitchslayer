import { ImageResponse } from "next/og";

export const alt =
  "PitchSlayer evidence-gated pitch review and AI defense rehearsal";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        padding: "42px",
        background:
          "radial-gradient(circle at 66% 18%, rgba(194,56,42,.16), transparent 32%), #11110f",
        color: "#f3eee3",
        fontFamily: "Arial, Helvetica, sans-serif",
      }}
    >
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          border: "1px solid rgba(243,238,227,.24)",
          boxShadow: "0 24px 70px rgba(0,0,0,.45)",
        }}
      >
        <div
          style={{
            width: "245px",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            padding: "34px 28px",
            borderRight: "1px solid rgba(243,238,227,.18)",
            background: "linear-gradient(180deg, rgba(255,255,255,.035), transparent)",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: "11px" }}>
            <div style={{ color: "#d54a3b", fontSize: 20, letterSpacing: ".18em" }}>
              PITCHSLAYER
            </div>
            <div style={{ color: "rgba(243,238,227,.58)", fontSize: 13, letterSpacing: ".14em" }}>
              CASE 01 / EVIDENCE GATE
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
            {[
              ["square", "MARCUS VC", "MARKET & MOAT"],
              ["circle", "PRIYA CUSTOMER", "URGENCY & SWITCHING"],
              ["triangle", "DEV PM", "SCOPE & DELIVERY"],
            ].map(([shape, name, lens]) => (
              <div
                key={name}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "12px",
                  paddingTop: "14px",
                  borderTop: "1px solid rgba(243,238,227,.14)",
                }}
              >
                <div
                  style={
                    shape === "triangle"
                      ? {
                          width: 0,
                          height: 0,
                          display: "flex",
                          borderLeft: "8px solid transparent",
                          borderRight: "8px solid transparent",
                          borderBottom: "15px solid #d54a3b",
                        }
                      : {
                          width: "15px",
                          height: "15px",
                          display: "flex",
                          borderRadius: shape === "circle" ? "50%" : 0,
                          background: "#d54a3b",
                        }
                  }
                />
                <div style={{ display: "flex", flexDirection: "column", gap: "3px" }}>
                  <div style={{ fontSize: 15, letterSpacing: ".04em" }}>{name}</div>
                  <div style={{ color: "rgba(243,238,227,.5)", fontSize: 10 }}>{lens}</div>
                </div>
              </div>
            ))}
          </div>

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              color: "rgba(243,238,227,.55)",
              fontSize: 12,
              lineHeight: 1.5,
            }}
          >
            <div>EVIDENCE BEFORE</div>
            <div>CONFIDENCE.</div>
          </div>
        </div>

        <div
          style={{
            position: "relative",
            flex: 1,
            display: "flex",
            flexDirection: "column",
            padding: "38px 52px 42px",
            overflow: "hidden",
            background:
              "linear-gradient(90deg, transparent 0 34px, rgba(194,56,42,.18) 34px 35px, transparent 35px), linear-gradient(150deg, #f8f2e7, #eee3d2)",
            color: "#1b1916",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              paddingBottom: "18px",
              borderBottom: "1px solid rgba(27,25,22,.24)",
              color: "rgba(27,25,22,.58)",
              fontSize: 13,
              letterSpacing: ".14em",
            }}
          >
            <div>BRIEF UNDER REVIEW</div>
            <div>PS / 2026</div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", marginTop: "36px" }}>
            <div style={{ color: "rgba(27,25,22,.55)", fontSize: 15, letterSpacing: ".16em" }}>
              EVIDENCE REVIEW
            </div>
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                marginTop: "4px",
                fontFamily: "Georgia, Times New Roman, serif",
                fontSize: 66,
                lineHeight: 1,
              }}
            >
              <div>Put your pitch</div>
              <div>on the record.</div>
            </div>
            <div
              style={{
                width: "590px",
                marginTop: "28px",
                color: "rgba(27,25,22,.68)",
                fontSize: 22,
                lineHeight: 1.45,
              }}
            >
              Get a BUILD / TEST / PIVOT / KILL next action from source-linked evidence gates, then
              defend the current hypothesis before an AI rehearsal panel.
            </div>
          </div>

          <div
            style={{
              position: "absolute",
              right: "48px",
              bottom: "46px",
              display: "flex",
              padding: "12px 22px 15px",
              border: "5px solid #c2382a",
              color: "#c2382a",
              fontSize: 64,
              fontWeight: 700,
              letterSpacing: ".04em",
              lineHeight: 1,
              transform: "rotate(-7deg)",
            }}
          >
            TEST
          </div>
        </div>
      </div>
    </div>,
    size,
  );
}
