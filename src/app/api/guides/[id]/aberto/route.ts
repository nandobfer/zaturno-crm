import { ok } from "@/lib/api/responses"
import { parseBody } from "@/lib/auth/company-route"
import { withAuthRoute } from "@/lib/auth/route"
import { resolveOpenCompany } from "@/features/assistant/server/route"
import { guideOpenedSchema } from "@/features/guides/schemas"
import { markGuideOpened } from "@/features/guides/services/guide-runtime-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * POST /api/guides/{id}/aberto — `{ versao, slug? }`: o guia abriu na tela. Grava "já viu" e garante a sessão do
 * guia no assistente (devolve `sessaoId`). Empresa sem acesso → 404 genérica.
 */
export const POST = withAuthRoute<{ id: string }>(async ({ req, auth, params }) => {
    const body = await parseBody(req, guideOpenedSchema)
    if (!body.ok) return body.response
    const company = await resolveOpenCompany(auth, body.data.slug)
    return ok(await markGuideOpened(params.id, body.data.versao, auth.userId, company?.id ?? null))
})
