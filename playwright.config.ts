import { defineConfig } from "@playwright/test";

const PORT = 3918;

// Usa o Edge ou o Chrome já instalados (sem baixar navegadores) e um banco isolado em .e2e/.
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 90_000,
  expect: { timeout: 10_000 },
  workers: 1,
  reporter: "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    channel: process.env.PW_CHANNEL ?? "msedge",
    locale: "pt-BR",
    trace: "retain-on-failure",
    // WebGL por software no modo headless, para a mesa de dados 3D.
    launchOptions: { args: ["--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] },
  },
  webServer: {
    command: `npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}/entrar`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: { DATABASE_PATH: ".e2e/app.db", UPLOAD_DIR: ".e2e/uploads", INSECURE_COOKIES: "1" },
  },
});
