import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { instanceActiveSchema } from "@/features/whatsapp/evolution/schemas"
import { setInstanceActive } from "@/features/whatsapp/evolution/server/instances"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** PUT /api/{slug}/settings/whatsapp/web/instances/{instanceId}/active — interruptor "Ativo" (reativar respeita o plano). */
export const PUT = withCompanyRoute<{ instanceId: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, instanceActiveSchema)
        if (!body.ok) return body.response
        return ok({ instance: await setInstanceActive(ctx, params.instanceId, body.data.ativo) })
    },
    { permission: "settings.whatsapp.select" },
)
