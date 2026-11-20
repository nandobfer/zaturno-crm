import { getFileUrl } from "@/lib/storage/s3"
import { logger } from "@/lib/logger"

/** Chave S3 do logo, sempre prefixada pela empresa. */
export function companyLogoKey(companyId: string, extension: string): string {
    return `companies/${companyId}/logo-${Date.now()}.${extension.replace(/^\./, "")}`
}

/** Chave S3 da capa do cartão do hub (#189), prefixada pela empresa. */
export function companyCoverKey(companyId: string, extension: string): string {
    return `companies/${companyId}/capa-${Date.now()}.${extension.replace(/^\./, "")}`
}

/** URL assinada do logo (ou da capa), ou `null` (sem logo ou storage indisponível: a UI usa as iniciais). */
export async function getCompanyLogoUrl(key: string | null | undefined): Promise<string | null> {
    if (!key) return null
    try {
        return await getFileUrl(key)
    } catch (error) {
        logger.warn({ err: error instanceof Error ? error.message : error, key }, "[companies] Logo indisponível")
        return null
    }
}
