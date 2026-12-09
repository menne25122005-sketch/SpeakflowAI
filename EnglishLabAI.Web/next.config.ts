import type { NextConfig } from "next";

const apiProxyTarget = (process.env.API_PROXY_TARGET ?? "http://localhost:5129").replace(/\/+$/, "");

const nextConfig: NextConfig = {
  // Tắt cacheComponents/partialPrefetching (mặc định chuẩn của Next.js) để tránh cảnh báo
  // `instant-unrendered-segment` trên các route bảo vệ bằng ProtectedRoute phía client (/admin/*, /my-courses, /profile).
  cacheComponents: false,
  experimental: {
    // Nâng giới hạn body qua Next.js rewrites proxy từ mặc định 10MB lên 215MB
    // (đồng bộ với giới hạn 210MB của EnglishLabAI.API cho upload video MP4 cục bộ).
    proxyClientMaxBodySize: "215mb",
    // Tăng timeout proxy lên 5 phút tránh ECONNRESET khi tải lên file video lớn.
    proxyTimeout: 300_000,
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${apiProxyTarget}/api/:path*`,
      },
      {
        source: "/uploads/:path*",
        destination: `${apiProxyTarget}/uploads/:path*`,
      },
    ];
  },
};

export default nextConfig;
