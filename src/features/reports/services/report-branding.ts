import { readFile } from "fs/promises"
import path from "path"
import sharp from "sharp"
import { dbConnect } from "@/lib/db"
import { Company } from "@/lib/db/models/Company"
import { brandFromColor } from "@/lib/zaturno/whitelabel"
import { derivePlatformTheme } from "@/lib/platform-theme/derive"
import { PLATFORM_ASSET_INFO } from "@/lib/platform-theme/assets"
import { getFileBuffer } from "@/lib/storage/s3"
import { loggerFor } from "@/lib/logger"
import { getPlatformAssetFile, getPlatformThemeState } from "@/features/platform-theme/services/platform-theme-service"
import { REPORT_WARNINGS } from "../constants"
import type { ReportBranding, ReportImage } from "../types"

/**
 * Identidade visual do relatório (ZC-30): cores do TEMA DA EMPRESA, logo e capa da empresa e o logo com nome do
 * Zaturno (integração Tema). Nada de cor ou cabeçalho fixo no código. Imagem ausente ou ilegível nunca quebra o
 * PDF: vira aviso (que o agente repassa à pessoa) e `warn` no log com a empresa.
 *
 * O `@react-pdf/renderer` só desenha PNG/JPG; logos e capas podem ser SVG/WEBP — o sharp converte.
 */

/** Largura máxima (px) das imagens no PDF: 3× a área útil, nítido sem inchar o arquivo. */
const MAX_IMAGE_WIDTH = 1545
const LOGO_MAX_WIDTH = 720
const COVER_RATIO = 3

/** Padrão de fábrica do logo com nome para fundo claro (rastreado no build pelo `next.config.ts`). */
export const FACTORY_ZATURNO_LOGO = path.join(process.cwd(), "public", PLATFORM_ASSET_INFO.logoNomeClaro.fallback)

/**
 * Cores do documento. A primária da empresa passa pelo whitelabel (o destaque do tema claro, com contraste AA para
 * o texto branco dos cabeçalhos); cor inválida → a primária da integração Tema, derivada do mesmo jeito.
 */
export function reportBrandColors(cores: { primaria?: string | null; secundaria?: string | null } | null | undefined, platformPrimaria: string | null): { corPrimaria: string; corSecundaria: string } {
    const brand = brandFromColor(cores?.primaria ?? "")
    const corPrimaria = brand ? brand.light.bold : derivePlatformTheme(platformPrimaria).brand.light.bold
    const secondary = cores?.secundaria ? brandFromColor(cores.secundaria) : null
    return { corPrimaria, corSecundaria: secondary ? secondary.light.bold : corPrimaria }
}

const isSvg = (contentType: string | null | undefined) => contentType === "image/svg+xml"

/** Qualquer imagem aceita pelo cadastro → PNG com dimensões (para caber sem distorcer). */
export async function toPdfImage(data: Buffer, contentType?: string | null, maxWidth = LOGO_MAX_WIDTH): Promise<ReportImage> {
    const { data: out, info } = await sharp(data, isSvg(contentType) ? { density: 300 } : {})
        .resize({ width: maxWidth, withoutEnlargement: true })
        .png()
        .toBuffer({ resolveWithObject: true })
    return { data: out, format: "png", width: info.width, height: info.height }
}

/** Mesmo efeito do `brightness-0` da interface: o logo claro vira preto, mantendo a transparência. */
export async function darkenLogo(image: ReportImage): Promise<ReportImage> {
    const alpha = await sharp(image.data).ensureAlpha().extractChannel(3).toBuffer()
    const data = await sharp({ create: { width: image.width, height: image.height, channels: 3, background: "#000000" } })
        .joinChannel(alpha)
        .png()
        .toBuffer()
    return { ...image, data }
}

/** Capa no enquadramento 3:1 do hub (`focoX`/`focoY` em %), como faixa no topo da primeira página. */
export async function cropCover(data: Buffer, focoX = 50, focoY = 50, contentType?: string | null): Promise<ReportImage> {
    const source = sharp(data, isSvg(contentType) ? { density: 150 } : {})
    const { width = 0, height = 0 } = await source.metadata()
    if (!width || !height) throw new Error("Capa sem dimensões")
    let region: { left: number; top: number; width: number; height: number }
    if (width / height > COVER_RATIO) {
        const cropWidth = Math.round(height * COVER_RATIO)
        region = { left: Math.round(((width - cropWidth) * clampPct(focoX)) / 100), top: 0, width: cropWidth, height }
    } else {
        const cropHeight = Math.round(width / COVER_RATIO)
        region = { left: 0, top: Math.round(((height - cropHeight) * clampPct(focoY)) / 100), width, height: cropHeight }
    }
    const { data: out, info } = await sharp(data, isSvg(contentType) ? { density: 150 } : {})
        .extract(region)
        .resize({ width: MAX_IMAGE_WIDTH, withoutEnlargement: true })
        .flatten({ background: "#ffffff" })
        .jpeg({ quality: 85 })
        .toBuffer({ resolveWithObject: true })
    return { data: out, format: "jpg", width: info.width, height: info.height }
}

const clampPct = (value: number) => Math.min(100, Math.max(0, Number.isFinite(value) ? value : 50))

/** Logo com nome do Zaturno para fundo claro: o enviado para fundo claro → o principal escurecido → o de fábrica. */
async function loadZaturnoLogo(): Promise<ReportImage> {
    const light = await getPlatformAssetFile("logoNomeClaro")
    if (light) return toPdfImage(await getFileBuffer(light.key), light.contentType)
    const main = await getPlatformAssetFile("logoNome")
    if (main) return darkenLogo(await toPdfImage(await getFileBuffer(main.key), main.contentType))
    return toPdfImage(await readFile(FACTORY_ZATURNO_LOGO), "image/webp")
}

interface CompanyIdentityDoc {
    nome: string
    cores?: { primaria?: string | null; secundaria?: string | null } | null
    logo?: { key: string; contentType: string } | null
    capa?: { key: string; contentType: string; focoX?: number | null; focoY?: number | null } | null
}

/** Identidade completa para o documento da empresa. */
export async function resolveReportBranding(companyId: string): Promise<ReportBranding> {
    await dbConnect()
    const log = loggerFor({ module: "reports", companyId })
    const [company, platform] = await Promise.all([Company.findById(companyId).select("nome cores logo capa").lean<CompanyIdentityDoc>(), getPlatformThemeState()])
    const empresaNome = company?.nome ?? ""
    const avisos: string[] = []
    const { corPrimaria, corSecundaria } = reportBrandColors(company?.cores, platform.primaria)

    let logoEmpresa: ReportImage | null = null
    if (!company?.logo?.key) {
        avisos.push(REPORT_WARNINGS.semLogo)
        log.warn({ companyId }, "[reports] Empresa sem logo; PDF com o nome no lugar")
    } else {
        try {
            logoEmpresa = await toPdfImage(await getFileBuffer(company.logo.key), company.logo.contentType)
        } catch (error) {
            avisos.push(REPORT_WARNINGS.logoIlegivel)
            log.warn({ err: error instanceof Error ? error.message : error, companyId, key: company.logo.key }, "[reports] Logo da empresa ilegível; PDF com o nome no lugar")
        }
    }

    let capa: ReportImage | null = null
    if (company?.capa?.key) {
        try {
            capa = await cropCover(await getFileBuffer(company.capa.key), company.capa.focoX ?? 50, company.capa.focoY ?? 50, company.capa.contentType)
        } catch (error) {
            avisos.push(REPORT_WARNINGS.capaIlegivel)
            log.warn({ err: error instanceof Error ? error.message : error, companyId, key: company.capa.key }, "[reports] Capa da empresa ilegível; PDF sem capa")
        }
    }

    let logoZaturno: ReportImage | null = null
    try {
        logoZaturno = await loadZaturnoLogo()
    } catch (error) {
        avisos.push(REPORT_WARNINGS.zaturnoIlegivel)
        log.warn({ err: error instanceof Error ? error.message : error, companyId }, "[reports] Logo do Zaturno ilegível; PDF com o nome no lugar")
    }

    return { empresaNome, corPrimaria, corSecundaria, logoEmpresa, capa, logoZaturno, avisos }
}
