import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { ok } from "@/lib/api/responses"
import { reasonPatchSchema } from "@/features/garimpeiro/schemas"
import { setReasonArchived, updateReasonText } from "@/features/garimpeiro/services/reason-service"

/**
 * PATCH /api/{slug}/settings/garimpeiro/reasons/{reasonId} — edita o texto (ZC-52) e/ou arquiva/reativa (arquivar não
 * devolve as empresas já barradas). Com os dois campos, aplica o texto e depois o arquivamento, num passo só.
 */
export const PATCH = withCompanyRoute<{ reasonId: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, reasonPatchSchema)
        if (!body.ok) return body.response
        let reasons = body.data.texto !== undefined ? await updateReasonText(ctx, params.reasonId, body.data.texto) : null
        if (body.data.arquivado !== undefined) reasons = await setReasonArchived(ctx, params.reasonId, body.data.arquivado)
        return ok(reasons)
    },
    { permission: "garimpeiro.configure" },
)
