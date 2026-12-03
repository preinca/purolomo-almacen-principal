import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  serverExternalPackages: ["postgres", "qrcode"],
  outputFileTracingIncludes: {
    "/etiquetas/planilla/[lotId]": ["./plantillas/22-LIF-018.xlsx"],
  },
};

export default nextConfig;
