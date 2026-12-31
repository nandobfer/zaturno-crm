import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { credentialIssueSchema, credentialRevokeSchema } from "@/features/marketing/sites/schemas"
import { assertCredentialRequest, sessionFingerprint } from "@/features/marketing/sites/server/credential-guard"
import { issueCredential, revokeCredential } from "@/features/marketing/sites/services/site-service"

/** POST /api/{slug}/marketing/sites/{siteId}/credential — emite ou troca a credencial; o valor só sai aqui (ZC-94). Exige a prova de `/confirmation`. */
export const POST = withCompanyRoute<{ siteId: string }>(
    async ({ req, ctx, params }) => {
        assertCredentialRequest(req)
        const body = await parseBody(req, credentialIssueSchema)
        if (!body.ok) return body.response
        return ok(await issueCredential(ctx, params.siteId, { ...body.data, sessao: sessionFingerprint(req) }), { status: 201, headers: { "Cache-Control": "no-store" } })
    },
    { permission: "marketing.configure" },
)

/** DELETE — revoga na hora, também com a prova. */
export const DELETE = withCompanyRoute<{ siteId: string }>(
    async ({ req, ctx, params }) => {
        assertCredentialRequest(req)
        const body = await parseBody(req, credentialRevokeSchema)
        if (!body.ok) return body.response
        return ok(await revokeCredential(ctx, params.siteId, { ...body.data, sessao: sessionFingerprint(req) }))
    },
    { permission: "marketing.configure" },
)
