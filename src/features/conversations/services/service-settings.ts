import { getIntegrationConfig } from "@/lib/integrations/config"
import type { ServicePerfilNoBalao } from "@/lib/integrations/catalog"
import { logger } from "@/lib/logger"

/**
 * Preferências do atendimento (integração global "Atendimento", GO-DEV-752). Falha na leitura
 * nunca quebra a conversa: cai no padrão ("só de quem não é o responsável").
 */
export async function getPerfilNoBalao(): Promise<ServicePerfilNoBalao> {
    try {
        const { perfilNoBalao } = await getIntegrationConfig("atendimento")
        return perfilNoBalao === "todos" ? "todos" : "outros"
    } catch (err) {
        logger.warn({ err }, "[conversations] Preferências do atendimento indisponíveis; usando o padrão")
        return "outros"
    }
}
