import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { restoreCompanyRole } from "@/features/company-roles/services/company-role-service"

/** POST /api/{slug}/roles/{id}/restore — "Restaurar do global": volta o conteúdo do original e a sincronização (`company.roles.edit`; 409 `ORIGIN_MISSING`). */
export const POST = withCompanyRoute<{ id: string }>(async ({ ctx, params }) => ok(await restoreCompanyRole(ctx, params.id)), {
    permission: "company.roles.edit",
})
