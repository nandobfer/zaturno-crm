import { ok } from "@/lib/api/responses"
import { withAssistantRoute } from "@/features/assistant/server/route"
import { requestTurnStop } from "@/features/assistant/server/turn-control"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

/**
 * POST /api/assistant/sessions/{id}/stop — "Parar" a resposta em andamento (o parcial é gravado como interrompido).
 * Fechar o chat ou a conexão NÃO para o turno; só esta rota. Sem turno em andamento, não faz nada.
 */
export const POST = withAssistantRoute<{ id: string }>(async ({ auth, params }) => ok(await requestTurnStop(params.id, auth.userId)))
