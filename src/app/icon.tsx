import { ImageResponse } from "next/og";

export const size = { width: 512, height: 512 };
export const contentType = "image/png";

export default function Icon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "linear-gradient(135deg, #0a0e14 0%, #1a2332 100%)",
          borderRadius: 96,
        }}
      >
        {/* Drawn rather than an emoji, which would be downloaded from a CDN during the build. */}
        <svg width="320" height="320" viewBox="0 0 200 200">
          <circle cx="100" cy="100" r="96" fill="#f5f7fa" />
          <polygon points="100,68 130,90 119,126 81,126 70,90" fill="#0a0e14" />
          <path d="M100,34 L72,30 L75,7 L125,7 L128,30Z M163,80 L158,51 L181,48 L196,95 L176,105Z M139,153 L164,140 L175,160 L134,190 L118,174Z M61,153 L82,174 L66,190 L25,160 L36,140Z M37,80 L24,105 L4,95 L19,48 L42,51Z" fill="#0a0e14" />
          <path d="M100,68 L100,34 M130,90 L163,80 M119,126 L139,153 M81,126 L61,153 M70,90 L37,80" stroke="#0a0e14" strokeWidth="6" />
          <circle cx="100" cy="100" r="96" fill="none" stroke="#0a0e14" strokeWidth="4" />
        </svg>
      </div>
    ),
    { ...size }
  );
}
