import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { assertTrustedMutation } from "@/lib/http/trusted-mutation"
import { issueActivationProof } from "@/features/marketing/conversions/destinations/meta-conversion-leads/activation-proof"
import { connectionRevisionSchema } from "@/features/marketing/conversions/destinations/meta-conversion-leads/schemas"

/** POST …/{connectionId}/activate/confirmation — prova da confirmação da pessoa, exigida para ativar pela tela. */
export const POST = withCompanyRoute<{ connectionId: string }>(
    async ({ req, ctx, params }) => {
        assertTrustedMutation(req)
        const body = await parseBody(req, connectionRevisionSchema)
        if (!body.ok) return body.response
        return ok(await issueActivationProof(ctx, params.connectionId, body.data.revisao))
    },
    { permission: "marketing.manage_sends" },
)
