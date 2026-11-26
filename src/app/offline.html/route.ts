import { getPlatformThemeState } from "@/features/platform-theme/services/platform-theme-service"
import { loadPlatformLogoImages } from "@/features/platform-theme/services/platform-logo-image"
import { offlinePageHtml } from "@/features/pwa/offline-page"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * GET /offline.html — página offline do app instalável (ZC-49), guardada pelo service worker na instalação. Pública por
 * estar fora do `matcher` do middleware (extensão `.html`). Tema indisponível → o de fábrica (`getPlatformThemeState`
 * nunca lança); logo indisponível → o nome em texto.
 */
export async function GET() {
    const { primaria, versions } = await getPlatformThemeState()
    const logos = await loadPlatformLogoImages(versions)
    return new Response(offlinePageHtml({ primaria, logos }), {
        headers: {
            "Content-Type": "text/html; charset=utf-8",
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
        },
    })
}
