import { ok } from "@/lib/api/responses"
import { withAuthRoute } from "@/lib/auth/route"
import { DomainError } from "@/lib/auth/company-route"
import { revokePersonalToken } from "@/features/mcp/services/personal-tokens"

/** DELETE /api/users/me/api-tokens/{tokenId} — revoga um token pessoal do MCP; deixa de funcionar na hora (ZC-19). */
export const DELETE = withAuthRoute<{ tokenId: string }>(
    async ({ auth, params }) => {
        if (auth.viewAs) throw new DomainError(403, "Ao visualizar como outra pessoa, não é possível gerar nem revogar tokens de acesso.", "VIEW_AS_READ_ONLY")
        await revokePersonalToken(auth, params.tokenId)
        return ok({ revogado: true })
    },
    { permission: "profile.api_token.manage" },
)
