import { ok } from "@/lib/api/responses"
import { withAuthRoute } from "@/lib/auth/route"
import { inviteAvailability } from "@/features/auth/services/account-invites"

/**
 * GET /api/users/invite-availability — o convite por e-mail pode sair agora? (ZC-82) `{ disponivel, motivo }` para os
 * formulários de cadastro (Administração › Usuários e o lote). Nunca falha: leitura com erro vira indisponível.
 */
export const GET = withAuthRoute(async () => ok(await inviteAvailability()), { anyPermission: ["users.edit", "users.invite_batch"] })
