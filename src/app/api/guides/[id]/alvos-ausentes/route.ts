import { ok } from "@/lib/api/responses"
import { parseBody } from "@/lib/auth/company-route"
import { withAuthRoute } from "@/lib/auth/route"
import { guideMissingTargetsSchema } from "@/features/guides/schemas"
import { reportMissingTargets } from "@/features/guides/services/guide-runtime-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** POST /api/guides/{id}/alvos-ausentes — `{ versao, alvos }`: elementos do guia que não apareceram na tela (aviso do editor). */
export const POST = withAuthRoute<{ id: string }>(async ({ req, params }) => {
    const body = await parseBody(req, guideMissingTargetsSchema)
    if (!body.ok) return body.response
    return ok(await reportMissingTargets(params.id, body.data.versao, body.data.alvos))
})
