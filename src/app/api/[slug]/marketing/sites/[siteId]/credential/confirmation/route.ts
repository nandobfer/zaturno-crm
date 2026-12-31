import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { credentialConfirmationSchema } from "@/features/marketing/sites/schemas"
import { assertCredentialRequest, sessionFingerprint } from "@/features/marketing/sites/server/credential-guard"
import { confirmCredentialOperation } from "@/features/marketing/sites/services/site-service"

/** POST …/credential/confirmation — prova de uso único para emitir, trocar ou revogar a credencial (ZC-94). */
export const POST = withCompanyRoute<{ siteId: string }>(
    async ({ req, ctx, params }) => {
        assertCredentialRequest(req)
        const body = await parseBody(req, credentialConfirmationSchema)
        if (!body.ok) return body.response
        return ok(await confirmCredentialOperation(ctx, params.siteId, body.data.operacao, sessionFingerprint(req)), { status: 201, headers: { "Cache-Control": "no-store" } })
    },
    { permission: "marketing.configure" },
)
