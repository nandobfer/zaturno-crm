import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { listNumberOptions } from "@/features/whatsapp/numbers/number-service"
import { WHATSAPP_NUMBER_PICKER_PERMISSIONS } from "@/features/whatsapp/numbers/constants"
import type { WhatsAppChannel } from "@/features/whatsapp/numbers/channel"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * GET /api/{slug}/whatsapp-numbers — números da empresa para escolher o número de envio (Nova conversa, campanha,
 * configurações de envio) e para o filtro do Atendimento. Só o resumo (título, número, situação, canal), sem credenciais.
 * ZC-47: lista os números da Meta e as instâncias de WhatsApp Web; `?canal=meta` (campanhas) ou `?canal=web` filtra.
 * `?todos=true` inclui os desativados (filtro e selos).
 */
export const GET = withCompanyRoute(
    async ({ req, ctx }) => {
        const params = new URL(req.url).searchParams
        const canal = params.get("canal")
        const canais: WhatsAppChannel[] | undefined = canal === "meta" || canal === "web" ? [canal] : undefined
        return ok({ numbers: await listNumberOptions(ctx.companyId, { includeInactive: params.get("todos") === "true", ...(canais ? { canais } : {}) }) })
    },
    { anyPermission: WHATSAPP_NUMBER_PICKER_PERMISSIONS },
)
