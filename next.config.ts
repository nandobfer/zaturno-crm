import type { NextConfig } from "next"
import pkg from "./package.json"

// Versão do build para o service worker do app instalável (ZC-49): o commit na Vercel; no Docker, o instante do build.
const APP_BUILD_ID = (process.env.VERCEL_GIT_COMMIT_SHA || process.env.SOURCE_COMMIT || `b${Date.now().toString(36)}`).slice(0, 40)

/**
 * Fontes padrão do pdfkit (usado pelo `@react-pdf/renderer`): o `pdfkit.node.mjs` as carrega com `createRequire`
 * (`#standard-fonts/*` → `js/standard-fonts/*.cjs` + `chunks/`), que o rastreamento do build com Webpack não segue.
 * Sem elas o PDF falha com MODULE_NOT_FOUND (ZC-60); o runner do Dockerfile valida com `scripts/check-pdf-render.mjs`.
 */
const PDF_RUNTIME_FILES = ["./node_modules/.pnpm/pdfkit@*/node_modules/pdfkit/js/**"]

/** Rotas que geram PDF: relatórios, propostas, cotações e quem os chama (assistente, MCP, Agente Vendedor). */
export const PDF_ROUTES = [
    "/api/[slug]/reports/pdf",
    "/api/[slug]/reports/[id]/pdf",
    "/api/[slug]/leads/[id]/proposals",
    "/api/[slug]/leads/[id]/proposals/[proposalId]/pdf",
    "/api/[slug]/leads/[id]/proposals/[proposalId]/send",
    "/api/[slug]/leads/[id]/quotes/[quoteId]/send",
    "/api/[slug]/leads/[id]/quotes/[quoteId]/pdf",
    "/api/[slug]/leads/[id]/quotes/[quoteId]/sends/[sendId]/pdf",
    "/api/[slug]/leads/[id]/quotes/[quoteId]/sends/[sendId]/resend",
    "/api/[slug]/settings/sales-agent/simulate",
    "/api/mcp",
    "/api/assistant/sessions/[id]/messages",
    "/api/assistant/actions/[id]",
    "/api/webhooks/meta",
    "/api/webhooks/whatsapp-web/[instanceId]",
] as const

/** Acrescenta as fontes do pdfkit a cada rota de `PDF_ROUTES`, preservando o que a rota já rastreia. */
function withPdfRuntime(includes: Record<string, string[]>): Record<string, string[]> {
    const merged = { ...includes }
    for (const route of PDF_ROUTES) merged[route] = [...(merged[route] ?? []), ...PDF_RUNTIME_FILES]
    return merged
}
const nextConfig: NextConfig = {
    output: "standalone",
    // PDF das propostas (e relatórios do assistente): o renderizador usa WASM (yoga) e fontes do pacote; roda fora do bundle.
    // O preflight do runner Docker também carrega mongoose fora do bundle.
    serverExternalPackages: ["@react-pdf/renderer", "sharp", "mongoose"],
    // Documentação do app (`aicontext/`) lida pelas ferramentas de documentação do MCP (ZC-19) e do Agente
    // Assistente (ZC-20, mesmas ferramentas): o standalone e a Vercel só levam os arquivos rastreados pelo build, e
    // os `.md` são lidos do disco em tempo de execução.
    outputFileTracingIncludes: {
        "/api/mcp": ["./aicontext/**/*.md", "./public/brand/*"],
        "/api/assistant/sessions/[id]/messages": ["./aicontext/**/*.md", "./public/brand/*"],
        "/api/assistant/actions/[id]": ["./aicontext/**/*.md", "./public/brand/*"],
        // Relatórios em PDF (ZC-30): logo de fábrica do Zaturno quando o tema não tem arquivo enviado.
        "/api/[slug]/reports/pdf": ["./public/brand/*"],
        "/api/[slug]/reports/[id]/pdf": ["./public/brand/*"],
        // App instalável (ZC-49): ícones e página offline geram a partir dos arquivos de fábrica quando o Tema não tem envio.
        "/api/platform-theme/pwa-icon/[variant]": ["./public/brand/*"],
        "/offline.html": ["./public/brand/*"],
        // Rotas de PDF (ZC-60): `withPdfRuntime`, depois deste objeto, acrescenta as fontes do pdfkit a todas.
    },
    env: {
        APP_VERSION: pkg.version,
        APP_BUILD_ID,
    },
    // URL antiga do cadastro em lote, do tempo do convite (#301): links salvos continuam abrindo a tela.
    async redirects() {
        return [{ source: "/administracao/usuarios/convidar-em-lote", destination: "/administracao/usuarios/cadastrar-em-lote", permanent: true }]
    },
}

nextConfig.outputFileTracingIncludes = withPdfRuntime(nextConfig.outputFileTracingIncludes ?? {})

export default nextConfig
