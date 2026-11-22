import { created, ok } from "@/lib/api/responses"
import { withAuthRoute } from "@/lib/auth/route"
import { DomainError, parseBody } from "@/lib/auth/company-route"
import { personalTokenInputSchema } from "@/features/mcp/schemas"
import { createPersonalToken, listPersonalTokens } from "@/features/mcp/services/personal-tokens"

/** GET /api/users/me/api-tokens — tokens pessoais do MCP vigentes de quem está logado (só metadados, ZC-19). */
export const GET = withAuthRoute(async ({ auth }) => ok(await listPersonalTokens(auth)), { permission: "profile.api_token.view" })

/** POST — gera um token (o valor só existe nesta resposta); `substituiTokenId` = "Gerar outro". */
export const POST = withAuthRoute(
    async ({ req, auth }) => {
        if (auth.viewAs) throw new DomainError(403, "Ao visualizar como outra pessoa, não é possível gerar nem revogar tokens de acesso.", "VIEW_AS_READ_ONLY")
        const body = await parseBody(req, personalTokenInputSchema)
        if (!body.ok) return body.response
        return created(await createPersonalToken(auth, body.data))
    },
    { permission: "profile.api_token.manage" },
)
