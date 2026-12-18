import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Todas as páginas dependem do usuário logado; não há conteúdo estático a pré-renderizar.
  cacheComponents: false,
  // Física dos dados (WebAssembly) roda no servidor sem passar pelo empacotador.
  serverExternalPackages: ["@dimforge/rapier3d-compat"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  experimental: {
    serverActions: {
      // Fichas grandes (histórico longo, muitos itens) cabem com folga.
      bodySizeLimit: "2mb",
    },
  },
};

export default nextConfig;
