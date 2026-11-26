import { NextResponse, type NextRequest } from "next/server"
import { isPwaIconVariant } from "@/lib/platform-theme/pwa"
import { logger } from "@/lib/logger"
import { getPlatformThemeState } from "@/features/platform-theme/services/platform-theme-service"
import { renderPwaIcon } from "@/features/platform-theme/services/pwa-icon"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * GET /api/platform-theme/pwa-icon/{variante} — PÚBLICA (o celular baixa os ícones do manifest sem sessão): PNG do
 * app instalado (ZC-49) nas variantes `192`, `512`, `maskable-512` e `apple-180`, do ícone enviado no Tema ou do de
 * fábrica. Com `?v=` (a URL do manifest muda a cada envio e a cada deploy), cache de um ano.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ variant: string }> }) {
    const { variant } = await params
    if (!isPwaIconVariant(variant)) return NextResponse.json({ success: false, error: "Ícone desconhecido" }, { status: 404 })
    try {
        const png = await renderPwaIcon(variant, await getPlatformThemeState())
        const versioned = req.nextUrl.searchParams.has("v")
        return new NextResponse(new Uint8Array(png), {
            headers: {
                "Content-Type": "image/png",
                "Cache-Control": versioned ? "public, max-age=31536000, immutable" : "public, max-age=300",
                "X-Content-Type-Options": "nosniff",
            },
        })
    } catch (error) {
        logger.error({ err: error instanceof Error ? error.message : error, variant }, "[platform-theme] Falha ao gerar o ícone do app instalado")
        return NextResponse.json({ success: false, error: "Ícone indisponível" }, { status: 500 })
    }
}
