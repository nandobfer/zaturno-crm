import { CAMPAIGN_HISTORY_LABEL, type CampaignApprovalAction } from "../constants"
import type { CampaignHistoryItemDto, CampaignListItemDto } from "../types"
import type { ChangeLine } from "./campaign-change"

/** Passo do histórico de aprovação já com o nome de quem fez. */
export interface NamedApprovalStep {
    acao: CampaignApprovalAction
    userNome: string
    observacao: string | null
    em: string
    /** Alteração aprovada ou autoaprovada: o que mudou (#293). */
    diff?: ChangeLine[] | null
}

/**
 * Histórico da campanha (do mais antigo ao mais recente): criação e cada passo da aprovação —
 * enviada, devolvida (com a observação), retirada, aprovada ou autoaprovada (com a justificativa) — e,
 * desde o #293, a campanha alterada durante a aprovação e cada passo das alterações em andamento.
 */
export function buildCampaignHistory(criada: { em: string; nome: string | null }, steps: readonly NamedApprovalStep[]): CampaignHistoryItemDto[] {
    const items: CampaignHistoryItemDto[] = [{ acao: "criar", label: CAMPAIGN_HISTORY_LABEL.criar, userNome: criada.nome ?? "Usuário", observacao: null, em: criada.em }]
    for (const step of steps) items.push({ acao: step.acao, label: CAMPAIGN_HISTORY_LABEL[step.acao] ?? step.acao, userNome: step.userNome, observacao: step.observacao, em: step.em, ...(step.diff?.length ? { diff: step.diff } : {}) })
    return items.sort((a, b) => a.em.localeCompare(b.em))
}

/**
 * Aprovação em vigor: a última aprovação (comum ou autoaprovação) que não foi seguida de nova submissão.
 * Editar uma campanha aprovada a devolve ao rascunho e exige nova aprovação — a anterior deixa de valer.
 * As ações de alteração (#293) não contam: "Aprovada por…" continua sendo a aprovação da campanha.
 */
export function currentApproval(steps: readonly NamedApprovalStep[]): CampaignListItemDto["aprovacaoResumo"] {
    for (let index = steps.length - 1; index >= 0; index -= 1) {
        const step = steps[index]!
        if (step.acao === "submeter") return null
        if (step.acao === "aprovar" || step.acao === "autoaprovar") return { por: step.userNome, em: step.em, auto: step.acao === "autoaprovar", justificativa: step.acao === "autoaprovar" ? step.observacao : null }
    }
    return null
}
