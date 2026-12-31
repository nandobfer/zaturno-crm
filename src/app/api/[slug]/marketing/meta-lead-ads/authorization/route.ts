import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { authorizationCompleteSchema } from "@/features/marketing/meta-lead-ads/schemas"
import { completeAuthorization, startAuthorization } from "@/features/marketing/meta-lead-ads/services/connection-service"

/** POST — abre uma autorização de uso único; só da tela, nunca das ferramentas de IA. */
export const POST = withCompanyRoute(async ({ ctx }) => ok(await startAuthorization(ctx)), { permission: "marketing.configure" })

/** PUT — troca o código da Meta e devolve as páginas liberadas, sem credencial. */
export const PUT = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, authorizationCompleteSchema)
        if (!body.ok) return body.response
        return ok(await completeAuthorization(ctx, body.data))
    },
    { permission: "marketing.configure" },
)
