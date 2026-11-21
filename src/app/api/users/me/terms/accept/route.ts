import { ok } from "@/lib/api/responses"
import { parseBody } from "@/lib/auth/company-route"
import { withAuthRoute } from "@/lib/auth/route"
import { legalAcceptSchema } from "@/features/legal/schemas"
import { acceptLegal } from "@/features/legal/services/legal-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** POST /api/users/me/terms/accept — `{ versao }`: aceita só a versão vigente (409 `LEGAL_VERSION_OUTDATED`). */
export const POST = withAuthRoute(
    async ({ req, auth }) => {
        const body = await parseBody(req, legalAcceptSchema)
        if (!body.ok) return body.response
        return ok(await acceptLegal(body.data.versao, auth))
    },
    { allowPendingTerms: true, allowPendingCompany: true },
)
