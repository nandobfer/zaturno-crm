import { ok, validationError } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { assertTrustedMutation } from "@/lib/http/trusted-mutation"
import { evidenceQuerySchema, evidenceSaveSchema } from "@/features/marketing/conversions/destinations/meta-whatsapp/schemas"
import { getConversionEvidence, saveConversionEvidence } from "@/features/marketing/conversions/services/conversion-evidence"

type Params = { id: string; conversionId: string }

/** GET …/conversions/{conversionId}/evidence?conversationId= — comprovação atual, conversas, mensagens e anúncios possíveis. */
export const GET = withCompanyRoute<Params>(
    async ({ req, ctx, params }) => {
        const query = evidenceQuerySchema.safeParse(Object.fromEntries(req.nextUrl.searchParams))
        if (!query.success) return validationError(query.error)
        return ok(await getConversionEvidence(ctx, params.id, params.conversionId, query.data.conversationId))
    },
    { permission: "marketing.manage_sends" },
)

/** PUT — declara onde o resultado aconteceu. O servidor confere cada referência. */
export const PUT = withCompanyRoute<Params>(
    async ({ req, ctx, params }) => {
        assertTrustedMutation(req)
        const body = await parseBody(req, evidenceSaveSchema)
        if (!body.ok) return body.response
        return ok(await saveConversionEvidence(ctx, params.id, params.conversionId, body.data))
    },
    { permission: "marketing.manage_sends" },
)
