import { ImageResponse } from "next/og";

export const alt = "Publishing Hub";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    <div
      style={{
        display: "flex",
        width: "100%",
        height: "100%",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "#17191c",
        color: "#f5f4f0",
        fontSize: 104,
        fontWeight: 700,
        letterSpacing: "-4px",
      }}
    >
      <div style={{ width: 52, height: 52, marginRight: 36, backgroundColor: "#d96b28" }} />
      Publishing Hub
    </div>,
    size,
  );
}
