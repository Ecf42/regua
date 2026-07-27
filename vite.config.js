import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

// A chave da API fica só aqui, no servidor de desenvolvimento.
// Ela nunca entra no bundle que roda no navegador.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const key = env.ANTHROPIC_API_KEY;

  return {
    plugins: [react()],
    server: {
      port: 5173,
      proxy: {
        "/api/anthropic": {
          target: "https://api.anthropic.com",
          changeOrigin: true,
          rewrite: () => "/v1/messages",
          configure: (proxy) => {
            proxy.on("proxyReq", (proxyReq) => {
              if (!key) return;
              proxyReq.setHeader("x-api-key", key);
              proxyReq.setHeader("anthropic-version", "2023-06-01");
            });
          }
        }
      }
    }
  };
});
