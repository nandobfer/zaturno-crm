import type { WhatsAppCostAlertConfig } from "@/features/whatsapp/costs/alert-config"
import type { ActiveAlertType, AlertBand, AlertDeadlineUnit, AlertGroup, AlertHistoryType, AlertRefKind, AlertStatus, AlertTab, AlertType, IgnoreReason } from "./constants"

export interface AlertTypeSettingDto {
    tipo: AlertType
    label: string
    descricao: string
    grupo: AlertGroup
    unidade: AlertDeadlineUnit | null
    unidadeLabel: string | null
    min: number | null
    max: number | null
    ligado: boolean
    prazo: number | null
    /** Tipo ainda sem motor: selo "Em desenvolvimento", sempre desligado. */
    emDesenvolvimento: boolean
    /** Pode ser ligado (funciona e, para Visita atrasada, a empresa usa Visitas). */
    disponivel: boolean
    /** Dependência do tipo em desenvolvimento ou aviso das Visitas desligadas. */
    aviso: string | null
    /** "O prazo é o da tela de origem." para os tipos sem prazo próprio. */
    semPrazoProprio: string | null
    /** Configuração própria do custo do WhatsApp (ZC-45). */
    volume?:number
    config?: WhatsAppCostAlertConfig
}

export interface AlertSettingsDto {
    tipos: AlertTypeSettingDto[]
    atualizadoEm: string | null
}

export interface AlertHistoryDto {
    tipo: AlertHistoryType
    em: string
    porNome: string
    /** Ignorado: o motivo e o detalhe também ficam no histórico. */
    motivoLabel: string | null
    detalhe: string | null
    /** Ignorado pelo lote (#287). */
    emLote: boolean
}

export interface AlertDto {
    id: string
    tipo: ActiveAlertType
    tipoLabel: string
    status: AlertStatus
    faixa: AlertBand
    titulo: string
    porque: string
    fechaQuando: string
    /** "Fecha sozinho quando" ou, nos tipos abertos por evento, "Como fecha". */
    fechaTitulo: string
    /** `false` = só fecha com "Marcar como resolvido" (sem "Ignorar"). */
    ignoravel: boolean
    responsavelId: string | null
    responsavelNome: string | null
    problemaDesde: string
    abertoEm: string
    fechadoEm: string | null
    fechamento: { porNome: string; em: string; motivo: IgnoreReason | null; motivoLabel: string | null; detalhe: string | null; emLote: boolean } | null
    ref: { tipo: AlertRefKind; acao: string; href: string }
    historico: AlertHistoryDto[]
}

export interface AlertListDto {
    itens: AlertDto[]
    /** Há mais alertas depois desta página. */
    temMais: boolean
    contagem: Record<AlertTab, number>
    /** A pessoa vê a Equipe (carteira sem restrição). */
    podeVerEquipe: boolean
    /** Pessoas com alertas abertos (filtro Responsável da visão Equipe). */
    responsaveis: Array<{ id: string; nome: string }>
}

export interface AlertSummaryDto {
    /** Abertos da pessoa (sino e menu). */
    meus: number
    equipe: number | null
    podeVerEquipe: boolean
    itensMeus: AlertDto[]
    itensEquipe: AlertDto[]
}

/** "Ignorar os N filtrados" (#287): quantos foram ignorados e se ficaram outros (acima do limite do lote). */
export interface BulkIgnoreResultDto {
    ignorados: number
    restantes: boolean
}
