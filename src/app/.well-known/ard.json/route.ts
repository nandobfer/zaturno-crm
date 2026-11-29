import { buildArdManifest } from "@/features/agent-discovery/ard-manifest"
import { publicSiteOrigin } from "@/features/landing/services/site-origin"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * GET /.well-known/ard.json — manifesto ARD para descoberta por agentes de IA (ZC-73), público por padrão exato no
 * middleware. O caminho antigo `/.well-known/ai-catalog.json` reexporta este handler.
 */
export async function GET() {
    const origin = await publicSiteOrigin()
    return new Response(JSON.stringify(buildArdManifest({ origin }), null, 2), {
        headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "public, max-age=3600",
            "X-Content-Type-Options": "nosniff",
        },
    })
}
