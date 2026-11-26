import { streamResponse, withAssistantRoute } from "@/features/assistant/server/route"
import { turnStreamFor } from "@/features/assistant/server/turn-control"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

/**
 * GET /api/assistant/sessions/{id}/stream — reconecta ao turno em andamento (NDJSON, mesmas linhas do envio): manda o
 * estado acumulado e segue ao vivo; sem turno, fecha na hora. Conversa de outra pessoa ou inexistente → 404.
 */
export const GET = withAssistantRoute<{ id: string }>(async ({ auth, params }) => streamResponse(await turnStreamFor(params.id, auth.userId)))
