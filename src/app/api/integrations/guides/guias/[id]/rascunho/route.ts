import { fail, ok } from "@/lib/api/responses"
import { parseBody } from "@/lib/auth/company-route"
import { withAuthRoute } from "@/lib/auth/route"
import { guideDraftSchema } from "@/features/guides/schemas"
import { discardGuideDraft, saveGuideDraft } from "@/features/guides/services/guide-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** PUT /api/integrations/guides/guias/{id}/rascunho — `{ rev, conteudo }`: salva o rascunho (a vigente não muda). */
export const PUT = withAuthRoute<{ id: string }>(
    async ({ req, auth, params }) => {
        const body = await parseBody(req, guideDraftSchema)
        if (!body.ok) return body.response
        return ok(await saveGuideDraft(params.id, body.data, auth))
    },
    { permission: "integrations.guides.edit" },
)

/** DELETE /api/integrations/guides/guias/{id}/rascunho?rev=N — Desfazer: o rascunho volta para a vigente. */
export const DELETE = withAuthRoute<{ id: string }>(
    async ({ req, auth, params }) => {
        const rev = Number(req.nextUrl.searchParams.get("rev"))
        if (!Number.isInteger(rev) || rev < 0) return fail(400, "Revisão inválida", "VALIDATION_ERROR")
        return ok(await discardGuideDraft(params.id, rev, auth))
    },
    { permission: "integrations.guides.edit" },
)
