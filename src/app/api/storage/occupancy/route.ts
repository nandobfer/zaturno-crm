import { withAuthRoute } from "@/lib/auth/route"
import { fail, ok } from "@/lib/api/responses"
import { logger } from "@/lib/logger"
import { getStorageOccupancy } from "@/features/storage/server/occupancy"

/** GET /api/storage/occupancy — espaço ocupado agora no bucket (aba Consumo). Sessão interna. */
export const GET = withAuthRoute(
    async () => {
        try {
            return ok(await getStorageOccupancy())
        } catch (error) {
            logger.warn({ err: error instanceof Error ? error.message : error }, "[storage] Falha ao calcular o espaço ocupado")
            return fail(502, "Não foi possível listar o storage. Verifique a configuração da integração e tente novamente.", "STORAGE_UNAVAILABLE")
        }
    },
    { permission: "integrations.storage_s3.view" },
)
