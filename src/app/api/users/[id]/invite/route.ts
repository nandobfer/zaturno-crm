import { ok } from "@/lib/api/responses"
import { withAuthRoute } from "@/lib/auth/route"
import { resendUserInvite } from "@/features/users/services/user-admin-service"

/**
 * POST /api/users/[id]/invite — reenvia o convite por e-mail de quem ainda não definiu a senha (ZC-82): `users.edit`,
 * hierarquia da edição; 409 com conta inativa, senha já definida ou convite indisponível. Devolve `{ enviado, motivo }`.
 */
export const POST = withAuthRoute<{ id: string }>(async ({ auth, params }) => ok(await resendUserInvite(params.id, auth)), { permission: "users.edit" })
