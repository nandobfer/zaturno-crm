import { publishCompanyEvent, publishToChannels, userChannel } from "@/lib/pusher/channels"
import { PORTFOLIO_REQUEST_EVENT, PORTFOLIO_RETURN_WARNING_EVENT, PORTFOLIOS_EVENT } from "../constants"

/**
 * Tempo real da carteira (issue #88), sempre depois de gravar e auditar, com payload mínimo:
 * - `portfolio-changed` no canal da filial (e `-all`): as telas de carteira refazem as consultas;
 * - `portfolio-request-updated` e `portfolio-return-warning` nos canais pessoais (toasts).
 */

export type PortfoliosChangeKind = "transferencia" | "cobertura" | "pedido" | "devolucao" | "configuracao"

export async function publishPortfoliosChanged(companyId: string, filialId: string | null, kind: PortfoliosChangeKind): Promise<void> {
    await publishCompanyEvent({ companyId, filialId, event: PORTFOLIOS_EVENT, payload: { kind } })
}

export interface RequestNotice {
    requestId: string
    /** criado (para o dono atual e quem decide), aprovado, recusado, atendido (para quem pediu). */
    acao: "criado" | "aprovado" | "recusado" | "atendido"
    tipo: "cliente" | "mais_clientes"
    clienteNome?: string | null
    solicitanteNome?: string | null
    clientesRecebidos?: number
}

export async function notifyRequest(companyId: string, userIds: readonly (string | null | undefined)[], notice: RequestNotice): Promise<void> {
    const users = [...new Set(userIds.filter((id): id is string => Boolean(id)))]
    if (!users.length) return
    await publishToChannels(users.map(userChannel), PORTFOLIO_REQUEST_EVENT, { companyId, ...notice }, companyId)
}

/** Aviso da devolução: um por pessoa, com o total e o primeiro cliente ("{cliente} volta ao Bolsão em {Y} dias"). */
/** `motivo`: "sem_contato" (padrão, Devolução ao Bolsão) ou "sem_venda" (Prazo para vender, issue #245). */
export async function notifyReturnWarning(companyId: string, userId: string, payload: { total: number; clienteNome: string; dias: number; motivo?: "sem_contato" | "sem_venda" }): Promise<void> {
    await publishToChannels([userChannel(userId)], PORTFOLIO_RETURN_WARNING_EVENT, { companyId, ...payload }, companyId)
}
