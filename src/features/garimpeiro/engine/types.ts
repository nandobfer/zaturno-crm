import type { Types } from "mongoose"
import type { CompanyContext } from "@/lib/auth/context"
import type { WebSearchEngine } from "@/lib/web-search"
import type { GarimpeiroFeatureSettings } from "@/features/ai/schemas"
import type { IGarimpeiroSettings } from "@/lib/db/models/GarimpeiroSettings"
import type { CustomFieldDto } from "@/features/custom-fields/types"
import type { ReasonExample } from "../services/reason-service"
import type { ScoredCriterion } from "../utils/scoring"

/** Estado de UM turno do Agente Garimpeiro (ZC-50), compartilhado pelas ferramentas. */
export interface ApprovedCandidate {
    nome: string
    site: string | null
    total: number
    pontuacao: ScoredCriterion[]
    /** O que o agente leu na pontuação (base da conferência final dos motivos no cadastro). */
    resumo: string
}

/** Motivo de desqualificação ativo no turno (ZC-66), com as empresas já barradas por ele. */
export interface TurnReason {
    id: string
    texto: string
    exemplos: ReasonExample[]
}

/** Candidata liberada na conferência dos motivos: o resumo lido e os motivos conferidos. */
export interface ClearedCandidate {
    resumo: string
    motivos: string[]
}

export interface GarimpeiroTurnState {
    runId: Types.ObjectId
    companyId: string
    ctx: CompanyContext
    feature: GarimpeiroFeatureSettings
    settings: IGarimpeiroSettings
    /** Campos personalizados do cliente que o agente preenche (`garimpeiroFillableFields`), lidos no início do turno. */
    camposFicha: CustomFieldDto[]
    engine: WebSearchEngine
    signal: AbortSignal
    /** Candidatas aprovadas na pontuação (chave de `prospectKey`). */
    approved: Map<string, ApprovedCandidate>
    /** Motivos ativos (relidos a cada conferência e no cadastro). */
    motivos: TurnReason[]
    /** Candidatas liberadas por `conferir_motivos` (chave de `prospectKey`). */
    cleared: Map<string, ClearedCandidate>
    /** Números confirmados por `verificar_whatsapp` (dígitos com 55). */
    validWhatsapp: Set<string>
    delivered: { clientId: string; leadId: string | null; nome: string } | null
    /** Alguma ferramenta com efeito (cadastro, memória) já rodou: o fallback não pode recomeçar o turno. */
    sideEffects: boolean
    buscas: { ok: number; falhas: number }
    resumo: string | null
}
