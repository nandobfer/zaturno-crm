import type { Types } from "mongoose"
import type { CompanyContext } from "@/lib/auth/context"
import type { WebSearchEngine } from "@/lib/web-search"
import type { GarimpeiroFeatureSettings } from "@/features/ai/schemas"
import type { IGarimpeiroSettings } from "@/lib/db/models/GarimpeiroSettings"
import type { CustomFieldDto } from "@/features/custom-fields/types"
import type { ScoredCriterion } from "../utils/scoring"

/** Estado de UM turno do Agente Garimpeiro (ZC-50), compartilhado pelas ferramentas. */
export interface ApprovedCandidate {
    nome: string
    site: string | null
    total: number
    pontuacao: ScoredCriterion[]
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
    /** Números confirmados por `verificar_whatsapp` (dígitos com 55). */
    validWhatsapp: Set<string>
    delivered: { clientId: string; leadId: string | null; nome: string } | null
    /** Alguma ferramenta com efeito (cadastro, memória) já rodou: o fallback não pode recomeçar o turno. */
    sideEffects: boolean
    buscas: { ok: number; falhas: number }
    resumo: string | null
}
