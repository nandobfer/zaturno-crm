import { Types } from "mongoose"
import { loggerFor } from "@/lib/logger"
import { AssistantSession } from "@/lib/db/models/Assistant"
import { ASSISTANT_REMOTE_TURN_POLL_MS } from "../constants"
import { loadOwnSession, toSessionDto } from "./sessions"
import { abortTurn, pingingStream, subscribeTurn } from "./turn-hub"

/**
 * Reconexão e "Parar" do turno em andamento (ZC-55). Sempre da própria pessoa: conversa de outra pessoa ou
 * inexistente responde 404 (`loadOwnSession`, que também fecha o turno órfão antes de responder).
 */

const log = loggerFor({ module: "assistant" })

/**
 * Stream de reconexão: o turno deste processo manda o estado acumulado e segue ao vivo; turno em outra instância
 * mantém a conexão com `ping` e fecha (com a sessão) quando ela sai de "respondendo"; sem turno, manda a sessão e
 * fecha na hora. Toda reconexão que termina normalmente traz `turn-end` ou `session`: sem eles, a conexão caiu.
 */
export async function turnStreamFor(sessionId: string, userId: string): Promise<ReadableStream<Uint8Array>> {
    const session = await loadOwnSession(sessionId, userId)
    const local = subscribeTurn(sessionId)
    if (local) return local
    if (session.status !== "running")
        return pingingStream((send, close) => {
            send({ type: "session", session: toSessionDto(session) })
            close()
        })
    return pingingStream((send, close) => {
        let active = true
        const poll = async () => {
            while (active) {
                await new Promise((resolve) => setTimeout(resolve, ASSISTANT_REMOTE_TURN_POLL_MS))
                if (!active) return
                const current = await loadOwnSession(sessionId, userId).catch(() => null)
                if (!current || current.status !== "running") {
                    if (current) send({ type: "session", session: toSessionDto(current) })
                    close()
                    return
                }
            }
        }
        void poll().catch(() => close())
        return () => {
            active = false
        }
    })
}

/** "Parar" explícito: marca na sessão (lida pelo batimento em qualquer instância) e aborta o turno deste processo. */
export async function requestTurnStop(sessionId: string, userId: string): Promise<{ stopped: boolean }> {
    const session = await loadOwnSession(sessionId, userId)
    if (session.status !== "running") return { stopped: false }
    const marked = await AssistantSession.updateOne({ _id: new Types.ObjectId(sessionId), userId: new Types.ObjectId(userId), status: "running" }, { $set: { stopRequestedAt: new Date() } })
    const local = abortTurn(sessionId)
    log.info({ sessionId, userId, local }, "[assistant] parar pedido para o turno em andamento")
    return { stopped: local || marked.modifiedCount > 0 }
}
