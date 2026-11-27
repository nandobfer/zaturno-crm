import type { LeadStage } from "@/features/funnel/constants"
import type { QueueFlag } from "@/features/conversations/utils/queues"
import type { CampaignStatus, GoalStatus } from "@/features/campaigns/constants"
import type { CampaignGoalProgressDto } from "@/features/campaigns/types"
import type { NotContactedReason } from "@/features/campaigns/utils/recipient-contact"
import type { HandoffReason, Play, RobotReason, Segment } from "@/features/sales-agent/constants"
import type { Indicator } from "./utils/trend"

/** DTOs do dashboard. Indicadores com período trazem `{ valor, anterior, tendencia }`. */

export type Dependent = { disponivel: false; motivo: string }

export interface MyDayDto {
    filas: Record<QueueFlag, number>
    criticas: QueueFlag[]
    proximasAcoes: Array<{ conversationId: string; nome: string; motivo: QueueFlag; ultimaMensagemEm: string | null }>
    /** `clientId: null` = lead sem cliente (contato não identificado ou temporário). */
    leadsQuentes: Array<{ leadId: string; clientId: string | null; razaoSocial: string; interesse: number }>
    recemAtribuidos: Array<{ leadId: string; clientId: string | null; razaoSocial: string; em: string }>
}

export interface MyResultsDto {
    convertido: Indicator
    taxaConversao: Indicator
    carteiraEmCotacao: number
    potencialVendaQuente: number
    leadsSemProposta: number
    respostas: Indicator
    tempoMedioRespostaMin: Indicator | null
}

export type TeamCardKey = "aguardando" | "sla_estourado" | "sem_responsavel" | "abandonadas" | "paradas"

export interface TeamDto {
    cards: Record<TeamCardKey, { total: number; itens: Array<{ conversationId: string; nome: string; responsavelNome: string | null }> }>
    vendedores: Array<{ id: string; nome: string; filiais: string[]; conversas: number; aguardando: number; slaEstourado: number; leadsAtivos: number; emCotacao: number }>
    leadsSemResponsavel: Array<{ leadId: string; razaoSocial: string; etapa: LeadStage }>
}

export interface ResultsDto {
    convertido: Indicator
    cotacaoAceitaCampanha: Indicator
    funil: Record<LeadStage, number>
    porFilial: Array<{ filialId: string; nome: string; regional: string | null; convertido: number | null }>
    porRegional: Array<{ regional: string; convertido: number | null }> | null
    mensal: Array<{ mes: string; valor: number | null; anoAnterior: number | null }> | null
    /** Metas financeiras das campanhas do período; `null` = nenhuma campanha com meta no período. */
    metasCampanhas: CampaignGoalsSummaryDto | null
}

export interface BaseDto {
    clientes: number
    novosClientes: Indicator
    comWhatsapp: number
    optOut: number
    taxaOptOut: number | null
    naoIdentificados: number
    /** Alcance das campanhas: alcançáveis (WhatsApp válido e sem opt-out), opt-out e sem WhatsApp (somam `clientes`). */
    alcance: { alcancaveis: number; optOut: number; semWhatsapp: number }
    porFilial: Array<{ filialId: string; nome: string; clientes: number }>
}

export interface CampaignsDashboardDto {
    ativas: Array<{
        id: string
        codigo: string
        nome: string
        status: string
        /** Progresso do disparo (contado nos destinatários); `null` = ainda sem destinatários. */
        progresso: { total: number; enviados: number; entregues: number; respostas: number; falhas: number } | null
        pausa: string | null
        limitacao: string | null
    }>
    tabela: Array<{
        id: string
        codigo: string
        nome: string
        status: string
        disparos: number
        /** % de respostas sobre os enviados; `null` sem envios. */
        taxaResposta: number | null
        leads: number
        optOuts: number
        /** Valor das cotações aceitas dos leads convertidos da campanha. */
        convertido: number
        /** Só para quem vê custos: custo real da Meta (`null` = sem envios ou indisponível). */
        /** Meta financeira: % atingida e status; `null` = campanha sem meta financeira. */
        metaFinanceira: { progresso: number | null; status: GoalStatus | null } | null
        custoReal?: number | null
        custoMoeda?: string | null
        /** Convertido ÷ custo real. */
        retorno?: number | null
        taxaOptOut?: number | null
        /** Só com `sales_agent.view`: atendimentos do agente com clientes da campanha (`null` = não atendeu). */
        agenteAtendimentos?: number | null
        agenteConversao?: number | null
    }>
    /** Custo real indisponível na Meta (mensagem pt-BR) — a tabela mostra "—". */
    custoIndisponivel?: string | null
    /** Algum custo ainda pode mudar (Meta consolida em algumas horas). */
    custoParcial?: boolean
}

/* ---------- Aba "Por campanha" (relatório de uma campanha) ---------- */

export interface CampaignReportOptionDto {
    id: string
    codigo: string
    nome: string
    status: CampaignStatus
    /** Início do disparo (ISO) e conclusão (ISO, `null` = em andamento). */
    inicio: string
    fim: string | null
}

export interface ReportFilterOption {
    id: string
    nome: string
    regionalId?: string | null
}

export interface ReportFilters {
    regional: string[]
    filial: string[]
    vendedor: string[]
}

export interface ReportFilterOptions {
    regionais: ReportFilterOption[]
    filiais: ReportFilterOption[]
    vendedores: ReportFilterOption[]
    /** Papel com carteira (Vendedor): o escopo já é a própria carteira, sem filtro de vendedor. */
    vendedorVisivel: boolean
}

export interface VolumeIndicatorRef {
    id: string
    nome: string
    unidade: string
}

export interface RankingEntryDto {
    vendedorId: string
    nome: string
    vendas: number
    valor: number
    volumes: Record<string, number>
    /** Oportunidades (clientes com lead) da campanha do vendedor. */
    oportunidades: number
    voce: boolean
}

export interface CampaignReportData {
    kpis: { clientes: number; contatados: number; naoContatados: number; convertidos: number; valor: number; volumes: Record<string, number> }
    conversao: { comContato: number; semContato: number }
    etapas: Array<{ etapa: LeadStage; total: number }>
    responsaveis: Array<{ id: string; nome: string; total: number }>
    motivos: Array<{ motivo: NotContactedReason; total: number; origem: string }>
    entrega: { publico: number; enviadas: number; entregues: number; lidas: number; responderam: number }
    diario: Array<{ dia: string; contatados: number; respostas: number; acumulado: number; noPeriodo: boolean }>
}

export interface CampaignReportDto {
    campanhas: CampaignReportOptionDto[]
    campanha: CampaignReportOptionDto | null
    /** Dias da campanha (Brasília, `YYYY-MM-DD`): vigência do disparo e o recorte aplicado. */
    vigencia: { de: string; ate: string } | null
    periodo: { de: string; ate: string } | null
    filtros: ReportFilters
    opcoes: ReportFilterOptions
    indicadoresVolume: VolumeIndicatorRef[]
    relatorio: CampaignReportData | null
    /** `null` sem a permissão `dashboard.ranking`. */
    ranking: { podeAlternar: boolean; filiais: RankingEntryDto[] | null; empresa: RankingEntryDto[] } | null
    /** Metas da campanha INTEIRA (os filtros não mudam meta nem realizado); `null` = campanha sem metas. */
    metas: CampaignReportGoalDto[] | null
    /** Agente Vendedor nesta campanha: só com `sales_agent.view` e quando o agente atendeu clientes dela. */
    agente?: AgentCampaignSummary | null
}

/* ---------- Metas da campanha no dashboard ---------- */

export interface GoalBreakdownRow {
    id: string
    nome: string
    /** Financeira: valor convertido; conversão: clientes convertidos. */
    realizado: number
    /** Conversão: taxa da linha (convertidos ÷ acionados), em %. */
    taxa: number | null
    /** Participação no total da campanha, em %. */
    participacao: number | null
    /** Linha dentro dos filtros atuais da aba (destacada). */
    filtrada: boolean
}

export interface GoalBreakdown {
    filiais: GoalBreakdownRow[]
    /** `null` sem `dashboard.ranking`. */
    vendedores: GoalBreakdownRow[] | null
    /** "Filtro atual": o que os filtros da aba representam do realizado; `null` sem filtro. */
    filtro: { rotulo: string; realizado: number; participacao: number | null } | null
}

export interface CampaignReportGoalDto extends CampaignGoalProgressDto {
    /** Só meta financeira e meta de conversão com público congelado. */
    detalhe: GoalBreakdown | null
}

export interface CampaignGoalsSummaryDto {
    /** Campanhas com meta financeira cujo período cruza o período filtrado. */
    total: number
    atingiram: number
    realizado: number
    meta: number
}

export interface MyCampaignGoalsDto {
    campanhas: Array<{
        id: string
        codigo: string
        nome: string
        periodo: { inicio: string | null; fim: string | null }
        metas: CampaignGoalProgressDto[]
        /** Contribuição do vendedor: valor convertido e clientes convertidos (acionados) dele. */
        voce: { valor: number; convertidos: number }
    }>
}

/* ---------- Aba "Agente Vendedor" ---------- */

export interface AgentFunnelStep {
    id: "atendimentos" | "cotacao" | "convertidos"
    label: string
    valor: number
    /** % sobre a etapa anterior (`null` na primeira ou sem base). */
    pctAnterior: number | null
}

export interface AgentEvolutionPoint {
    /** Início do dia ou da semana (Brasília, `YYYY-MM-DD`). */
    inicio: string
    atendimentos: number
    passagens: number
    conversoes: number
}

export interface AgentGroupStats {
    atendimentos: number
    taxaCotacao: number | null
    taxaConversao: number | null
    /** % dos atendimentos com pelo menos uma jogada aceita. */
    taxaJogadasAceitas: number | null
}

export interface AgentBranchRow {
    filialId: string | null
    nome: string
    atendimentos: number
    passagens: number
    taxaCotacao: number | null
    taxaConversao: number | null
    valorConvertido: number
}

export interface SalesAgentDashboardDto {
    /** `false` em "Todo o período": sem comparação com o período anterior. */
    comparacao: boolean
    totais: {
        atendimentos: Indicator | null
        passagens: Indicator | null
        taxaCotacao: Indicator | null
        taxaConversao: Indicator | null
        duracaoMediaMin: Indicator | null
        valorConvertido: Indicator | null
    }
    /** Sem a passagem: ela não é etapa (ver `agentFunnel`), aparece ao lado com `passagens` e `destinos`. */
    funil: { etapas: AgentFunnelStep[] }
    evolucao: { granularidade: "dia" | "semana"; pontos: AgentEvolutionPoint[] }
    motivos: Array<{ motivo: HandoffReason; label: string; total: number; pct: number }>
    destinos: Array<{ destino: "vendedor" | "bolsao"; total: number; pct: number }>
    segmentos: Array<{ segmento: Segment; atendimentos: number; taxaCotacao: number | null; taxaConversao: number | null }>
    jogadas: Array<{ jogada: Play; label: string; oferecidas: number; aceitas: number; taxaAceite: number | null }>
    /** `null` sem atendimentos do grupo de controle no período. */
    grupos: { jogadas: AgentGroupStats; controle: AgentGroupStats } | null
    filiais: AgentBranchRow[]
    /**
     * ZC-69: mensagens de robô ignoradas no período (sem atendimento). Respeitam período, filial e escopo; os filtros de
     * motivo, destino, cotação, segmento e grupo não se aplicam, e com filtro de campanha o total é zero.
     */
    robo: { total: number; motivos: Array<{ motivo: RobotReason; label: string; total: number }> }
}

export interface AgentCampaignSummary {
    atendimentos: number
    passagens: number
    /** Atendimentos em que o agente montou ou enviou cotação. */
    cotacoes: number
    convertidos: number
    taxaConversao: number | null
    valorConvertido: number
}
