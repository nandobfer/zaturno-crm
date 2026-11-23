import { logger } from "@/lib/logger"
import { GUIDE_WINDOW } from "@/lib/integrations/catalog"
import { getIntegrationConfig } from "@/lib/integrations/config"
import type { GuideWindowDto } from "../types"

const clamp = (value: unknown, limits: { padrao: number; min: number; max: number }) => {
    const number = typeof value === "number" && Number.isFinite(value) ? Math.round(value) : limits.padrao
    return Math.min(Math.max(number, limits.min), limits.max)
}

/** Tamanho dentro dos limites; valor ausente ou inválido vira o padrão. */
export function toGuideWindow(values: Partial<Record<"janelaLargura" | "janelaAltura", unknown>> | null | undefined): GuideWindowDto {
    return { largura: clamp(values?.janelaLargura, GUIDE_WINDOW.largura), altura: clamp(values?.janelaAltura, GUIDE_WINDOW.altura) }
}

/** Tamanho do painel do guia (ZC-24). Nunca lança: com a integração ilegível, valem os padrões. */
export async function getGuideWindow(): Promise<GuideWindowDto> {
    try {
        return toGuideWindow(await getIntegrationConfig("guides"))
    } catch (error) {
        logger.warn({ err: error instanceof Error ? error.message : error }, "[guides] Tamanho da janela indisponível; usando o padrão")
        return toGuideWindow(null)
    }
}
