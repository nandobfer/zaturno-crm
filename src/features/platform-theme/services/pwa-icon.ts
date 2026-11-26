import { readFile } from "fs/promises"
import path from "path"
import sharp from "sharp"
import { getFileBuffer } from "@/lib/storage/s3"
import { loggerFor } from "@/lib/logger"
import { MASKABLE_SAFE_ZONE, pwaManifestColor, PWA_ICON_VARIANTS, type PwaIconVariantName } from "@/lib/platform-theme/pwa"
import { getPlatformAssetFile, type PlatformThemeState } from "./platform-theme-service"
import { createRenderMemo, themeMemoKey } from "./render-memo"

/**
 * Ícones do app instalado (ZC-49): PNG no tamanho pedido, a partir do ícone com fundo enviado na integração Tema ou
 * do de fábrica. O maskable encaixa o ícone na área segura (80% do lado) e continua a borda até o canto, para o
 * recorte do Android (círculo, gota) nunca cortar o desenho.
 */

/** Padrões de fábrica (rastreados no build pelo `next.config.ts`). */
export const FACTORY_PWA_ICON = path.join(process.cwd(), "public", "brand", "zaturno-favicon-512.png")
export const FACTORY_MASKABLE_ICON = path.join(process.cwd(), "public", "brand", "zaturno-icone-fundo-preto.webp")

interface IconSource {
    data: Buffer
    contentType: string
}

const log = () => loggerFor({ module: "platform-theme" })

/** Qualquer formato aceito no Tema → PNG quadrado `size`, transparência sobre `background`. */
async function squarePng(source: IconSource, size: number, background: string): Promise<Buffer> {
    return sharp(source.data, source.contentType === "image/svg+xml" ? { density: 300 } : {})
        .resize(size, size, { fit: "contain", background })
        .flatten({ background })
        .png()
        .toBuffer()
}

async function maskablePng(source: IconSource, size: number, background: string): Promise<Buffer> {
    const inner = Math.round(size * MASKABLE_SAFE_ZONE)
    const before = Math.floor((size - inner) / 2)
    const after = size - inner - before
    const icon = await squarePng(source, inner, background)
    return sharp(icon).extend({ top: before, bottom: after, left: before, right: after, extendWith: "copy" }).png().toBuffer()
}

async function render(source: IconSource, variant: PwaIconVariantName, background: string): Promise<Buffer> {
    const { size, maskable } = PWA_ICON_VARIANTS[variant]
    return maskable ? maskablePng(source, size, background) : squarePng(source, size, background)
}

async function factorySource(variant: PwaIconVariantName): Promise<IconSource> {
    const maskable = PWA_ICON_VARIANTS[variant].maskable
    return maskable ? { data: await readFile(FACTORY_MASKABLE_ICON), contentType: "image/webp" } : { data: await readFile(FACTORY_PWA_ICON), contentType: "image/png" }
}

const iconMemo = createRenderMemo<Buffer>()

/** Esvazia a memória dos ícones (testes). */
export const clearPwaIconMemo = () => iconMemo.clear()

/**
 * PNG da variante, gerado uma vez por (tema, variante) no processo. Arquivo enviado ilegível ou fora do storage → o
 * de fábrica, com aviso no log (e sem guardar, para tentar o enviado de novo no próximo pedido).
 */
export async function renderPwaIcon(variant: PwaIconVariantName, state: PlatformThemeState): Promise<Buffer> {
    return iconMemo.get(themeMemoKey(state, variant), async () => {
        const background = pwaManifestColor(state.primaria)
        if (state.versions.icone) {
            try {
                const stored = await getPlatformAssetFile("icone")
                if (stored) return { value: await render({ data: await getFileBuffer(stored.key), contentType: stored.contentType }, variant, background), cacheable: true }
            } catch (error) {
                log().warn({ err: error instanceof Error ? error.message : error, variant }, "[platform-theme] Ícone enviado ilegível; usando o de fábrica no app instalado")
            }
            return { value: await render(await factorySource(variant), variant, background), cacheable: false }
        }
        return { value: await render(await factorySource(variant), variant, background), cacheable: true }
    })
}
