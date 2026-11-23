import { loggerFor } from "@/lib/logger"
import { getPaymentsAvailability } from "@/lib/payments/resolve"
import { loadPlansCatalog } from "@/features/plans/services/plans-service"
import { DEFAULT_SUBSCRIBE_BUTTON_TEXT } from "../constants"
import type { PublicSubscribeStateDto } from "../types"

/**
 * Botão de assinar dos cards de plano (landing e app, ZC-23): aparece com o gateway configurado e o webhook registrado;
 * o texto vem da integração Planos. Nunca lança: qualquer falha esconde o botão.
 */
export async function getPublicSubscribeState(): Promise<PublicSubscribeStateDto> {
    try {
        const [availability, catalog] = await Promise.all([getPaymentsAvailability(), loadPlansCatalog()])
        return { disponivel: availability.disponivel, textoBotao: catalog.textoBotaoAssinatura }
    } catch (error) {
        loggerFor({ module: "billing" }).warn({ err: error instanceof Error ? error.message : error }, "[billing] Estado da assinatura indisponível; botões ocultos")
        return { disponivel: false, textoBotao: DEFAULT_SUBSCRIBE_BUTTON_TEXT }
    }
}
