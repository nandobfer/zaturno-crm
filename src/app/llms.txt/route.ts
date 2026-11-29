import { buildLlmsTxt } from "@/features/agent-discovery/llms-txt"
import { getPublicLandingContent } from "@/features/landing/services/landing-service"
import { publicSiteOrigin } from "@/features/landing/services/site-origin"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * GET /llms.txt — descoberta por agentes de IA (ZC-73): Markdown servido como texto, público por padrão exato no
 * middleware. Conteúdo da integração "Landing Page" (`getPublicLandingContent` nunca lança).
 */
export async function GET() {
    const [origin, content] = await Promise.all([publicSiteOrigin(), getPublicLandingContent()])
    return new Response(buildLlmsTxt({ origin, content }), {
        headers: {
            "Content-Type": "text/plain; charset=utf-8",
            "Cache-Control": "public, max-age=3600",
            "X-Content-Type-Options": "nosniff",
        },
    })
}
