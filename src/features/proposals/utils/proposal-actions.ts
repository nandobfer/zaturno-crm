import { inGender, type ProposalFlag } from "../constants"
import type { ProposalDto } from "../types"

/**
 * Selos visíveis de uma versão, na ordem de importância (RF-021). "Vencida" só aparece enquanto a
 * proposta aguarda o cliente: com resultado registrado, some (RN-019, CA-077).
 */
export function proposalFlags(proposal: ProposalDto): ProposalFlag[] {
    const flags: ProposalFlag[] = []
    if (proposal.substituida) flags.push("substituida")
    if (proposal.cancelada) flags.push("cancelada")
    if (proposal.resposta.situacao === "aprovada") flags.push("aprovada")
    if (proposal.resposta.situacao === "reprovada") flags.push("reprovada")
    if (proposal.vencida && !proposal.substituida && !proposal.cancelada && proposal.resposta.situacao === "sem_resposta") flags.push("vencida")
    if (proposal.desatualizada) flags.push("desatualizada")
    return flags
}

export interface ProposalPermissions {
    create: boolean
    send: boolean
}

export interface ProposalRowActions {
    send: boolean
    resend: boolean
    regenerate: boolean
    approve: boolean
    reject: boolean
    undo: boolean
}

/**
 * Ações de cada versão: enviar só a vigente (não substituída, cancelada, vencida nem reprovada —
 * RF-027); "Reenviar" quando o último envio falhou; "Gerar nova versão" na atual vencida,
 * desatualizada ou reprovada; resultado (aprovar, reprovar, trocar e desfazer) na vigente,
 * inclusive vencida (RN-022, RN-041). `readOnly`: lead perdido (RN-052) — só o PDF.
 */
export function proposalRowActions(proposal: ProposalDto, can: ProposalPermissions, readOnly = false): ProposalRowActions {
    const vigente = proposal.atual && !proposal.substituida && !proposal.cancelada
    const sendable = !readOnly && vigente && !proposal.vencida && proposal.resposta.situacao !== "reprovada"
    const lastSend = proposal.envios[proposal.envios.length - 1]
    const result = can.create && vigente
    return {
        send: can.send && sendable,
        resend: can.send && sendable && lastSend?.status === "falha",
        regenerate: !readOnly && can.create && vigente && proposal.cotacaoAberta && (proposal.vencida || proposal.desatualizada || proposal.resposta.situacao === "reprovada"),
        approve: result && proposal.resposta.situacao !== "aprovada",
        reject: result && proposal.resposta.situacao !== "reprovada",
        undo: result && proposal.resposta.situacao !== "sem_resposta",
    }
}

/** Rótulo de um selo no gênero da categoria ("Vencida" / "Vencido"). */
export const flagLabel = (label: string, proposal: Pick<ProposalDto, "categoria">) => inGender(label, proposal.categoria.artigo)

/** "{Título} nº {número}: marcada como aprovada." no gênero da categoria (MSG-033). */
export function resultMessage(proposal: Pick<ProposalDto, "categoria" | "numero" | "resposta">): string {
    const { titulo, artigo } = proposal.categoria
    if (proposal.resposta.situacao === "sem_resposta") return `${titulo} nº ${proposal.numero}: resultado desfeito.`
    return `${titulo} nº ${proposal.numero}: ${inGender("marcada", artigo)} como ${inGender(proposal.resposta.situacao, artigo)}.`
}
