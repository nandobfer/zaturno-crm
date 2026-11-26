import { z } from "zod"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { ok } from "@/lib/api/responses"
import { setReasonArchived } from "@/features/garimpeiro/services/reason-service"

const bodySchema = z.object({ arquivado: z.boolean() })

/** PATCH /api/{slug}/settings/garimpeiro/reasons/{reasonId} — arquiva ou reativa (não devolve as empresas já barradas). */
export const PATCH = withCompanyRoute<{ reasonId: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, bodySchema)
        if (!body.ok) return body.response
        return ok(await setReasonArchived(ctx, params.reasonId, body.data.arquivado))
    },
    { permission: "garimpeiro.configure" },
)
