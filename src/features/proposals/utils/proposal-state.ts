import { responseStatusOf, type ProposalResponseStatus } from "../constants"

/**
 * Estado derivado de uma versão de proposta (sem I/O; usado no DTO e nos guardas do servidor):
 * - Substituída: há versão mais nova da mesma cotação (RN-016);
 * - Cancelada: a cotação de origem foi cancelada (RN-012);
 * - Vencida: a validade passou (RN-019);
 * - Desatualizada: versão atual de cotação aberta alterada depois da geração (RN-020);
 * - Aprovada / Reprovada: resultado registrado pelo vendedor ou pelo funil (RN-022).
 */

export interface ProposalStateInput {
    versao: number
    validaAte: Date | string
    criadaEm: Date | string
    substituidaEm?: Date | string | null
    canceladaEm?: Date | string | null
    resposta?: { situacao: ProposalResponseStatus | string } | null
}

export interface ProposalQuoteState {
    status: "aberta" | "aceita" | "cancelada"
    itensAlteradosEm?: Date | string | null
}

export interface ProposalState {
    atual: boolean
    substituida: boolean
    cancelada: boolean
    vencida: boolean
    desatualizada: boolean
    cotacaoAberta: boolean
    resposta: ProposalResponseStatus
}

const time = (value: Date | string) => new Date(value).getTime()

export function proposalState(proposal: ProposalStateInput, quote: ProposalQuoteState | null, latestVersao: number, now = new Date()): ProposalState {
    const atual = proposal.versao >= latestVersao
    const substituida = Boolean(proposal.substituidaEm) || !atual
    const cancelada = Boolean(proposal.canceladaEm) || quote?.status === "cancelada"
    const cotacaoAberta = quote?.status === "aberta"
    const alterada = Boolean(quote?.itensAlteradosEm) && time(quote!.itensAlteradosEm!) > time(proposal.criadaEm)
    return {
        atual,
        substituida,
        cancelada,
        vencida: time(proposal.validaAte) < now.getTime(),
        desatualizada: atual && !substituida && !cancelada && cotacaoAberta && alterada,
        cotacaoAberta,
        resposta: responseStatusOf(proposal.resposta?.situacao),
    }
}

export type SendBlockCode = "PROPOSAL_REPLACED" | "PROPOSAL_CANCELLED" | "PROPOSAL_EXPIRED" | "PROPOSAL_REJECTED" | "PROPOSAL_OUTDATED"

/**
 * Por que a versão não pode ser enviada (RF-027), na ordem de prioridade. Desatualizada só bloqueia
 * sem a confirmação explícita do vendedor (MSG-015).
 */
export function sendBlockOf(state: ProposalState, confirmarDesatualizada: boolean): SendBlockCode | null {
    if (state.substituida) return "PROPOSAL_REPLACED"
    if (state.cancelada) return "PROPOSAL_CANCELLED"
    if (state.resposta === "reprovada") return "PROPOSAL_REJECTED"
    if (state.vencida) return "PROPOSAL_EXPIRED"
    if (state.desatualizada && !confirmarDesatualizada) return "PROPOSAL_OUTDATED"
    return null
}

/**
 * Registrar, trocar ou desfazer o resultado (RN-022, RN-041): só na versão vigente (atual, não
 * substituída nem cancelada), inclusive vencida. Não muda a validade nem libera o envio.
 */
export const canRecordResult = (state: ProposalState) => state.atual && !state.substituida && !state.cancelada

/** "Gerar nova versão" faz sentido: versão atual de cotação aberta vencida, desatualizada ou recusada. */
export const canRegenerate = (state: ProposalState) => state.atual && !state.cancelada && state.cotacaoAberta && (state.vencida || state.desatualizada || state.resposta === "reprovada")
