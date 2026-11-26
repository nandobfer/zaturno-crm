import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { createInstanceSchema } from "@/features/whatsapp/evolution/schemas"
import { createInstance, listInstances } from "@/features/whatsapp/evolution/server/instances"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/{slug}/settings/whatsapp/web/instances — instâncias de WhatsApp Web, disponibilidade do servidor e uso do plano. */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await listInstances(ctx)), { permission: "settings.whatsapp.view" })

/** POST — cria a instância (limite do plano) e registra o webhook automaticamente. */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, createInstanceSchema)
        if (!body.ok) return body.response
        return ok(await createInstance(ctx, body.data, new URL(req.url).origin), { status: 201 })
    },
    { permission: "settings.whatsapp.edit" },
)
