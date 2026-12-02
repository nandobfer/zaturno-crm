import { readFile } from "fs/promises"
import path from "path"
import sharp from "sharp"
import { getFileBuffer } from "@/lib/storage/s3"
import { PLATFORM_ASSET_INFO, type PlatformAssetVersions } from "@/lib/platform-theme/assets"
import { getPlatformAssetFile, type PlatformThemeState } from "./platform-theme-service"
import { createRenderMemo, themeMemoKey } from "./render-memo"

/**
 * Logo dos e-mails da Autenticação (convite e confirmação de cadastro, ZC-82): o logo com nome PARA FUNDO CLARO (o
 * e-mail é branco), em PNG — Gmail e Outlook bloqueiam SVG e a biblioteca descarta logo SVG. Regra:
 * - versão para fundo claro enviada no Tema → ela;
 * - só a versão principal (clara, para fundo escuro) enviada → sem logo (ficaria invisível no branco; o e-mail mostra o
 *   nome do app na cor primária);
 * - nada enviado → o de fábrica para fundo claro.
 */

/** Largura máxima (2× a exibida no e-mail). */
const EMAIL_LOGO_WIDTH = 400

export const EMAIL_LOGO_ROUTE = "/api/platform-theme/email-logo"

/** Há logo para o e-mail com estes arquivos? */
export function hasEmailLogo(versions: PlatformAssetVersions): boolean {
    return Boolean(versions.logoNomeClaro) || !versions.logoNome
}

/** URL absoluta do logo do e-mail (com a versão, para o cliente de e-mail não segurar o antigo), ou `null`. */
export function emailLogoUrl(origin: string, versions: PlatformAssetVersions): string | null {
    if (!hasEmailLogo(versions)) return null
    return `${origin}${EMAIL_LOGO_ROUTE}?v=${encodeURIComponent(versions.logoNomeClaro ?? "fabrica")}`
}

async function source(versions: PlatformAssetVersions): Promise<Buffer | null> {
    if (versions.logoNomeClaro) {
        const stored = await getPlatformAssetFile("logoNomeClaro")
        if (stored) return getFileBuffer(stored.key)
    }
    if (versions.logoNome) return null
    return readFile(path.join(process.cwd(), "public", PLATFORM_ASSET_INFO.logoNomeClaro.fallback))
}

const memo = createRenderMemo<Buffer | null>(2)

/** Esvazia a memória (testes). */
export const clearEmailLogoMemo = () => memo.clear()

/** PNG do logo do e-mail (`null` = sem logo). Gerado uma vez por versão dos arquivos no processo. */
export async function renderEmailLogo(state: PlatformThemeState): Promise<Buffer | null> {
    return memo.get(themeMemoKey({ primaria: null, versions: state.versions }, "email-logo"), async () => {
        const data = await source(state.versions)
        const value = data ? await sharp(data, { density: 300 }).resize({ width: EMAIL_LOGO_WIDTH, withoutEnlargement: true }).png().toBuffer() : null
        return { value, cacheable: true }
    })
}
