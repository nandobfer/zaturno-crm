import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { renameInstanceSchema } from "@/features/whatsapp/evolution/schemas"
import { deleteInstance, getInstanceLive, renameInstance } from "@/features/whatsapp/evolution/server/instances"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/{slug}/settings/whatsapp/web/instances/{instanceId} — estado ao vivo (conexão, perfil e QR). */
export const GET = withCompanyRoute<{ instanceId: string }>(async ({ ctx, params }) => ok({ instance: await getInstanceLive(ctx, params.instanceId) }), {
    permission: "settings.whatsapp.view",
})

/** PUT — renomeia. */
export const PUT = withCompanyRoute<{ instanceId: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, renameInstanceSchema)
        if (!body.ok) return body.response
        return ok({ instance: await renameInstance(ctx, params.instanceId, body.data.rotulo) })
    },
    { permission: "settings.whatsapp.edit" },
)

/** DELETE — exclui (some da Evolution e dos seletores; as conversas ficam só para leitura). */
export const DELETE = withCompanyRoute<{ instanceId: string }>(
    async ({ ctx, params }) => {
        await deleteInstance(ctx, params.instanceId)
        return ok({ removida: true })
    },
    { permission: "settings.whatsapp.edit" },
)
