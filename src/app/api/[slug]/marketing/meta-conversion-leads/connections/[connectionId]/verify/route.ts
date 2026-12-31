import { ok } from "@/lib/api/responses"
import { connectionRevisionSchema } from "@/features/marketing/conversions/destinations/meta-conversion-leads/schemas"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { assertTrustedMutation } from "@/lib/http/trusted-mutation"
import { verifyConnection } from "@/features/marketing/conversions/destinations/meta-conversion-leads/verification-service"

/** POST …/{connectionId}/verify — confere ativos e permissões na Meta. Não ativa a transmissão. */
export const POST = withCompanyRoute<{ connectionId: string }>(async ({ req, ctx, params }) => {
    assertTrustedMutation(req)
    const body = await parseBody(req, connectionRevisionSchema)
    if (!body.ok) return body.response
    return ok(await verifyConnection(ctx, params.connectionId, body.data.revisao))
}, { permission: "marketing.configure" })
