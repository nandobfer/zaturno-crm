import { getFileUrl } from "@/lib/storage/s3"
import { logger } from "@/lib/logger"

/** URL assinada da imagem do produto, ou `null` (sem imagem ou storage indisponível: a UI usa um ícone). */
export async function productImageUrl(key: string | null | undefined): Promise<string | null> {
    if (!key) return null
    try {
        return await getFileUrl(key)
    } catch (error) {
        logger.warn({ err: error instanceof Error ? error.message : error, key }, "[products] Imagem indisponível")
        return null
    }
}
