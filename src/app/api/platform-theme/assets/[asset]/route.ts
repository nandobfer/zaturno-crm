import { NextResponse, type NextRequest } from "next/server"
import { isPlatformAsset, PLATFORM_ASSET_INFO, type PlatformAsset } from "@/lib/platform-theme/assets"
import { getFileObject } from "@/lib/storage/s3"
import { logger } from "@/lib/logger"
import { resolvePublicOrigin } from "@/lib/http/public-origin"
import { getPlatformAssetFile } from "@/features/platform-theme/services/platform-theme-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** Sem envio: o padrão de fábrica; versão para fundo claro sem envio próprio cai na versão principal. */
function fallbackUrl(req: NextRequest, asset: PlatformAsset) {
    return new URL(PLATFORM_ASSET_INFO[asset].fallback, resolvePublicOrigin(req.headers, req.url))
}

/**
 * GET /api/platform-theme/assets/{arquivo} — PÚBLICA (login e favicon aparecem sem sessão): serve o arquivo de
 * marca enviado na integração Tema, ou redireciona para o padrão de fábrica. Com `?v=` (a URL que a interface
 * usa muda a cada envio), o arquivo pode ficar em cache por um ano.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ asset: string }> }) {
    const { asset } = await params
    if (!isPlatformAsset(asset)) return NextResponse.json({ success: false, error: "Arquivo de marca desconhecido" }, { status: 404 })
    try {
        const stored = await getPlatformAssetFile(asset)
        if (!stored) return NextResponse.redirect(fallbackUrl(req, asset), 307)
        const file = await getFileObject(stored.key)
        const versioned = req.nextUrl.searchParams.has("v")
        return new NextResponse(file.body as BodyInit, {
            headers: {
                "Content-Type": stored.contentType,
                "Cache-Control": versioned ? "public, max-age=31536000, immutable" : "public, max-age=300",
                "X-Content-Type-Options": "nosniff",
                ...(stored.contentType === "image/svg+xml" ? { "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox" } : {}),
            },
        })
    } catch (error) {
        logger.warn({ err: error instanceof Error ? error.message : error, asset }, "[platform-theme] Arquivo de marca indisponível; usando o de fábrica")
        return NextResponse.redirect(fallbackUrl(req, asset), 307)
    }
}
