import type { Types } from "mongoose"
import type { VisitCycle } from "@/features/visits/constants"
import type { AlertBand, AlertRefKind } from "../constants"

/** Uma ocorrência do problema encontrada pela regra (vira, no máximo, um alerta). */
export interface AlertOccurrence {
    /** Identifica a ocorrência dentro do tipo (ex.: tarefa + prazo). */
    chave: string
    responsavelId: string | null
    filialId: string | null
    ref: { tipo: AlertRefKind; id: string; clientId: string | null; leadId: string | null }
    titulo: string
    porque: string
    problemaDesde: Date
    /** Faixa da ocorrência quando o tipo tem mais de uma (custo do WhatsApp: aviso → Atenção, crítico → Agir agora). */
    faixa?: AlertBand
}

export interface RuleContext {
    companyId: string
    /** Prazo configurado do tipo, na unidade dele. */
    prazo: number
    now: Date
    /** Ciclo de visita da empresa (só Visita atrasada). */
    ciclo: VisitCycle
    /** Configuração própria do tipo (custo do WhatsApp). */
    config?: unknown
}

export type AlertRule = (ctx: RuleContext) => Promise<AlertOccurrence[]>

export const idOf = (value: Types.ObjectId | string | null | undefined): string | null => (value ? String(value) : null)

/** ponytail: teto por tipo e empresa para a rotina não estourar o tempo; paginar se alguma empresa chegar perto. */
export const RULE_LIMIT = 5000
