import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { resendCompanyUserInvite } from "@/features/company-users/services/company-user-service"

/**
 * POST /api/{slug}/users/{id}/invite — reenvia o convite por e-mail de quem, vinculado a esta empresa, ainda não definiu
 * a senha (ZC-82). `company.users.edit`; usuário de outra empresa → 404; acima na hierarquia → 403; inativo, senha já
 * definida ou convite indisponível → 409. Devolve `{ enviado, motivo }`.
 */
export const POST = withCompanyRoute<{ id: string }>(async ({ ctx, params }) => ok(await resendCompanyUserInvite(ctx, params.id)), { permission: "company.users.edit" })
