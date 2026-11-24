import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { listNumberOptions } from "@/features/whatsapp/numbers/number-service"
import { WHATSAPP_NUMBER_PICKER_PERMISSIONS } from "@/features/whatsapp/numbers/constants"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * GET /api/{slug}/whatsapp-numbers — números da empresa para escolher o número de envio (Nova conversa, campanha,
 * configurações de envio) e para o filtro do Atendimento. Só o resumo (título, número, situação), sem credenciais.
 * `?todos=true` inclui os desativados (filtro e selos).
 */
export const GET = withCompanyRoute(
    async ({ req, ctx }) => ok({ numbers: await listNumberOptions(ctx.companyId, { includeInactive: new URL(req.url).searchParams.get("todos") === "true" }) }),
    { anyPermission: WHATSAPP_NUMBER_PICKER_PERMISSIONS },
)
