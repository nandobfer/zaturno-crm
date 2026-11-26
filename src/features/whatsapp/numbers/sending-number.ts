import { resolveSendingNumber } from "./directory"

/**
 * Número de envio configurado de um envio sem conversa (resumo matinal, lembrete de visita, propostas e cotações,
 * ZC-37): devolve o id, ou o problema em pt-BR para o relatório da rotina e o aviso da tela. ZC-47: aceita instâncias
 * de WhatsApp Web; desconectada falha com o motivo (o envio automático fica registrado e não sai).
 */
export const SENDING_NUMBER_PROBLEMS = {
    sem_numero: "Escolha o número de envio nas configurações.",
    desativado: "O número de envio configurado está desativado.",
    removido: "O número de envio configurado foi removido.",
    desconectado: "A instância de WhatsApp Web configurada para o envio está desconectada.",
    sem_whatsapp: "O WhatsApp não está configurado para esta empresa.",
} as const

export type SendingNumberCheck = { ok: true; numberId: string } | { ok: false; problema: string }

export async function sendingNumberProblem(companyId: string, numberId: string | null | undefined): Promise<SendingNumberCheck> {
    if (!numberId) return { ok: false, problema: SENDING_NUMBER_PROBLEMS.sem_numero }
    const resolution = await resolveSendingNumber(companyId, numberId)
    if (resolution.ok) return { ok: true, numberId: resolution.number.id }
    if (resolution.reason === "inactive") return { ok: false, problema: SENDING_NUMBER_PROBLEMS.desativado }
    if (resolution.reason === "not_found") return { ok: false, problema: SENDING_NUMBER_PROBLEMS.removido }
    if (resolution.reason === "disconnected") return { ok: false, problema: SENDING_NUMBER_PROBLEMS.desconectado }
    return { ok: false, problema: SENDING_NUMBER_PROBLEMS.sem_whatsapp }
}
