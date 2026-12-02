import { NextResponse, type NextRequest } from "next/server"
import { logger } from "@/lib/logger"
import { getPlatformThemeState } from "@/features/platform-theme/services/platform-theme-service"
import { renderEmailLogo } from "@/features/platform-theme/services/email-logo"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * GET /api/platform-theme/email-logo — PÚBLICA (o cliente de e-mail baixa a imagem sem sessão): o logo com nome para
 * fundo claro em PNG, usado no cabeçalho dos e-mails de convite e de confirmação de cadastro (ZC-82). 404 quando o
 * Tema não tem logo para fundo claro (o e-mail mostra o nome). Com `?v=`, cache de um ano.
 */
export async function GET(req: NextRequest) {
    try {
        const png = await renderEmailLogo(await getPlatformThemeState())
        if (!png) return NextResponse.json({ success: false, error: "Logo indisponível" }, { status: 404 })
        const versioned = req.nextUrl.searchParams.has("v")
        return new NextResponse(new Uint8Array(png), {
            headers: {
                "Content-Type": "image/png",
                "Cache-Control": versioned ? "public, max-age=31536000, immutable" : "public, max-age=300",
                "X-Content-Type-Options": "nosniff",
            },
        })
    } catch (error) {
        logger.error({ err: error instanceof Error ? error.message : error }, "[platform-theme] Falha ao gerar o logo dos e-mails")
        return NextResponse.json({ success: false, error: "Logo indisponível" }, { status: 500 })
    }
}
