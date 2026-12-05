import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// 배포 경로(base).
// - 기본값 "./"(상대 경로)은 GitHub Pages 하위 경로(/quick-life-tools/), 도메인 루트,
//   Netlify/Vercel, 로컬 file:// 어디에 올려도 에셋 경로가 깨지지 않습니다.
// - 절대 경로로 고정해야 할 때만 VITE_BASE_PATH=/quick-life-tools/ 처럼 지정해 빌드하세요.
const base = process.env.VITE_BASE_PATH?.trim() || "./";

export default defineConfig({
  base,
  plugins: [react()],
  server: { host: "127.0.0.1" },
  preview: { host: "127.0.0.1" },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
    restoreMocks: true,
  },
});
