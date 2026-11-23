import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { deleteCompanyRole, getCompanyRole, updateCompanyRole } from "@/features/company-roles/services/company-role-service"

type Params = { id: string }

/**
 * GET /api/{slug}/roles/{id} — perfil desta empresa ou o perfil do dono (leitura) (`company.roles.view`). Perfil de outra
 * empresa ou global → 404.
 * PATCH — edita (destaca o clone sincronizado); DELETE — exclui (409 `ROLE_HAS_MEMBERS` com membros desta empresa).
 * Ambos com `company.roles.edit` e só abaixo de quem edita (403 `HIERARCHY`); o perfil do dono → 403 `OWNER_ROLE_READ_ONLY`.
 */
export const GET = withCompanyRoute<Params>(async ({ ctx, params }) => ok(await getCompanyRole(ctx, params.id)), { permission: "company.roles.view" })

export const PATCH = withCompanyRoute<Params>(async ({ req, ctx, params }) => ok(await updateCompanyRole(ctx, params.id, await req.json().catch(() => null))), {
    permission: "company.roles.edit",
})

export const DELETE = withCompanyRoute<Params>(async ({ ctx, params }) => ok(await deleteCompanyRole(ctx, params.id)), { permission: "company.roles.edit" })
