import type { NextConfig } from "next"
import pkg from "./package.json"

const nextConfig: NextConfig = {
    output: "standalone",
    // PDF das propostas: o renderizador usa WASM (yoga) e fontes do pacote; roda fora do bundle.
    serverExternalPackages: ["@react-pdf/renderer"],
    env: {
        APP_VERSION: pkg.version,
    },
    // URL antiga do cadastro em lote, do tempo do convite (#301): links salvos continuam abrindo a tela.
    async redirects() {
        return [{ source: "/administracao/usuarios/convidar-em-lote", destination: "/administracao/usuarios/cadastrar-em-lote", permanent: true }]
    },
}

export default nextConfig
