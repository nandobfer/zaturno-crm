import { readFile } from "fs/promises"
import path from "path"
import sharp from "sharp"
import { getFileBuffer } from "@/lib/storage/s3"
import { loggerFor } from "@/lib/logger"
import { PLATFORM_ASSET_INFO, type PlatformAsset, type PlatformAssetVersions } from "@/lib/platform-theme/assets"
import { getPlatformAssetFile } from "./platform-theme-service"

/** Largura máxima do logo embutido (2× a exibida): nítido sem inchar a página. */
const LOGO_WIDTH = 480

/**
 * Logos com nome da plataforma como data URI (PNG), para páginas que precisam abrir sem rede (página offline do app
 * instalado, ZC-49). Mesma regra da interface: o enviado; a versão para fundo claro sem envio próprio vira `null`
 * quando a principal foi enviada (a página escurece a principal); sem envio, o de fábrica.
 */
export interface PlatformLogoImages {
    /** Versão clara, para fundo escuro. `null` = indisponível (a página mostra o nome em texto). */
    logoNome: string | null
    /** Versão para fundo claro; `null` = escurecer a principal. */
    logoNomeClaro: string | null
}

const log = () => loggerFor({ module: "platform-theme" })

async function toDataUri(data: Buffer, contentType: string): Promise<string> {
    const png = await sharp(data, contentType === "image/svg+xml" ? { density: 300 } : {})
        .resize({ width: LOGO_WIDTH, withoutEnlargement: true })
        .png()
        .toBuffer()
    return `data:image/png;base64,${png.toString("base64")}`
}

async function load(asset: PlatformAsset, versions: PlatformAssetVersions): Promise<string | null> {
    try {
        if (versions[asset]) {
            const stored = await getPlatformAssetFile(asset)
            if (stored) return await toDataUri(await getFileBuffer(stored.key), stored.contentType)
        }
        const lightOf = PLATFORM_ASSET_INFO[asset].lightOf
        if (lightOf && versions[lightOf]) return null
        return await toDataUri(await readFile(path.join(process.cwd(), "public", PLATFORM_ASSET_INFO[asset].fallback)), "image/webp")
    } catch (error) {
        log().warn({ err: error instanceof Error ? error.message : error, asset }, "[platform-theme] Logo indisponível para a página offline")
        return null
    }
}

export async function loadPlatformLogoImages(versions: PlatformAssetVersions): Promise<PlatformLogoImages> {
    const [logoNome, logoNomeClaro] = await Promise.all([load("logoNome", versions), load("logoNomeClaro", versions)])
    return { logoNome, logoNomeClaro }
}
