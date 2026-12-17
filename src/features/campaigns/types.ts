import type { WhatsAppTemplateListDto } from "@/features/settings/types"
import type { OfferSituation } from "@/features/offers/constants"
import type { CampaignApprovalAction, CampaignOfferMode, CampaignStatus, GoalStatus } from "./constants"
import type { CampaignInput } from "./schemas"
import type { ChangeLine } from "./utils/campaign-change"
import type { CampaignEditMode } from "./utils/lifecycle"
import type { AppliedFilterKey, AudienceResult, ExclusionReason } from "./utils/audience"
import type { PurchaseStatus } from "@/features/clients/constants"
import type { SchedulePlan } from "./utils/schedule-plan"
import type { MessagingLimitSource } from "./utils/messaging-tier"
import type { RecipientData } from "./utils/template-variables"
import type { NotContactedReason } from "./utils/recipient-contact"
import type { LeadStage } from "@/features/funnel/constants"
import type { AudienceClassificadorDto } from "@/features/classificador/types"
import type { ReportFilterOptions, ReportFilters, VolumeIndicatorRef } from "@/features/dashboard/types"

/** DTOs das campanhas. O disparo sai pelo canal WhatsApp do CRM (motor de disparo, `dispatch/engine.ts`). */

export interface DispatchProgressDto {
    total: number
    pendentes: number
    enviando: number
    enviados: number
    entregues: number
    lidas: number
    respostas: number
    falhas: number
    /** Falharam depois de enviadas (status `failed` da Meta). */
    falhasAposEnvio: number
    cancelados: number
    excluidos: number
}

/** Custo real da campanha (Meta, ZC-37): o do número de envio no período, rateado pelo volume cobrável dela. */
export interface CampaignCostDto {
    disponivel: boolean
    /** Motivo de não haver custo (ex.: ainda não enviou). */
    motivo: string | null
    custo: number | null
    moeda: string
    porCategoria: Array<{ categoria: string; entregues: number; volumeNumero: number; custoNumero: number; custo: number }>
    /** Valores da Meta ainda podem mudar (campanha em andamento ou encerrada há menos de 24 h). */
    parcial: boolean
    /** Número cadastrado também em outra empresa: custo médio por mensagem. */
    compartilhado: boolean
    periodo: { inicio: string; fim: string } | null
    avisos: string[]
}

export interface CampaignDispatchDto {
    /** Aprovada: público congelado e envios a cargo do motor de disparo. */
    publicada: boolean
    estado: string | null
    progresso: DispatchProgressDto | null
    /** `desde`: quando a campanha foi pausada. */
    pausa: { motivo: string; texto: string; automatica: boolean; desde: string | null } | null
    limitacao: { motivo: string; texto: string; desde: string } | null
    /** Aviso do número de envio (sem pausar); `detalhe` = texto da Meta. */
    aviso: { motivo: string; texto: string; detalhe: string | null; em: string } | null
    iniciadoEm: string | null
    concluidoEm: string | null
    atualizadoEm: string | null
    cancelados: number | null
    /** Por que terminou sem enviar tudo (ex.: número removido). */
    motivoConclusao: string | null
    /** Leads criados pelos envios desta campanha. */
    leads: number
}

export interface CampaignListItemDto {
    id: string
    codigo: string
    nome: string
    objetivo: string
    /** Situação exibida (`ativa`/`concluida` dependem da data fim; ver `utils/campaign-situation.ts`). */
    status: CampaignStatus
    oferta: { id: string; nome: string; situacao: OfferSituation } | null
    /** O que a campanha divulga e, nos produtos avulsos, quantos são. */
    ofertaModo: CampaignOfferMode
    produtosAvulsos: number
    /** Período da campanha (dias `yyyy-MM-dd`). */
    periodo: { inicio: string | null; fim: string | null }
    publicoEstimado: { contatos: number; clientes: number }
    agendaInicio: string | null
    terminoPrevisto: string | null
    disparo: CampaignDispatchDto
    submetidaPor: string | null
    criadaEm: string
    criadaPor: { id: string | null; nome: string } | null
    /** Última aprovação (comum ou autoaprovação, com a justificativa). */
    aprovacaoResumo: { por: string; em: string; auto: boolean; justificativa: string | null } | null
    /** Alteração aguardando aprovação (#293): quem enviou e quando. */
    alteracaoPendente: { enviadaPor: { id: string; nome: string }; enviadaEm: string } | null
}

/** Alteração pendente no detalhe (#293): o que mudou e a campanha como vai ficar. */
export interface CampaignPendingChangeDto {
    enviadaPor: { id: string; nome: string }
    enviadaEm: string
    mudancas: ChangeLine[]
    /** A campanha como vai ficar depois de aprovada (resumo da tela de aprovação). */
    input: CampaignInput
}

export interface CampaignHistoryItemDto {
    acao: CampaignApprovalAction | "criar"
    label: string
    userNome: string
    observacao: string | null
    em: string
    /** Alteração aprovada ou autoaprovada: o que mudou (#293). */
    diff?: ChangeLine[] | null
}

/** Meta da campanha com o realizado (automático para as métricas padrão, manual nas personalizadas). */
export interface CampaignGoalProgressDto {
    goalTypeId: string
    nome: string
    tipoValor: "percentual" | "moeda" | "numero"
    metrica: "financeira" | "conversao" | "acionamento" | null
    valor: number
    realizado: number | null
    /** Realizado ÷ meta (0–1+); `null` sem realizado. */
    progresso: number | null
    atingida: boolean
    manual: boolean
    realizadoEm: string | null
    /** Quem informou o realizado (só personalizadas). */
    realizadoPorNome: string | null
    /** Onde a meta deveria estar hoje (mesma unidade da meta); `null` fora do andamento ou sem base. */
    ritmoEsperado: number | null
    status: GoalStatus | null
}

export interface CampaignDetailDto extends CampaignListItemDto {
    input: CampaignInput
    exclusoes: AudienceResult["exclusoes"]
    plano: SchedulePlan | null
    /** Template e texto efetivamente disparados. */
    templateEnviado: string | null
    textoEnviado: string | null
    aprovacao: Array<{ acao: string; userNome: string; observacao: string | null; em: string }>
    historico: CampaignHistoryItemDto[]
    regras: string
    /** Status gravado (o `status` é a situação exibida). */
    statusGravado: CampaignStatus
    /** Edita tudo (Rascunho, Agendada e, para quem submeteu, Aguardando aprovação). */
    podeEditar: boolean
    /** Como o assistente abre para quem tem `campaigns.edit` (#293). */
    modoEdicao: CampaignEditMode
    motivoBloqueioEdicao: string | null
    /** Versão revisada (atualização gravada): aprovar confere que ninguém alterou a campanha depois (#293). */
    versao: string | null
    /** Alteração aguardando aprovação, com o que mudou (#293). */
    alteracao: CampaignPendingChangeDto | null
}

/** Cliente de exemplo do público (dados das variáveis do template). */
export type AudienceSampleDto = RecipientData

/** Histórico de compras para o filtro "Compra de produtos" e a demanda (issue #125): indisponível = motivo. */
export interface PurchaseHistoryStatusDto {
    disponivel: boolean
    /** A empresa escolheu uma fonte (não está em "Não usar"), mesmo ainda sem dados. */
    configurada: boolean
    motivo: string | null
}

/** Faturamento de 12 meses da empresa (filtro "Faturamento", #197): indisponível = motivo. */
export interface RevenueStatusDto {
    disponivel: boolean
    motivo: string | null
}

/** Campo de lista do cliente oferecido no grupo "Dados do cliente" do segmento (ZC-87). */
export interface SegmentClientFieldDto {
    chave: string
    rotulo: string
    tipo: "lista" | "lista_multipla"
    opcoes: string[]
}

/**
 * Prévia do público. Os detalhes do #197 (`porFiltro` … `faturamento`) vêm só da prévia em tempo real;
 * o público gravado da campanha traz só os números e a régua.
 */
export interface AudiencePreviewDto {
    clientes: number
    contatos: number
    exclusoes: Partial<Record<ExclusionReason, number>>
    amostra?: AudienceSampleDto | null
    faixaEmRisco?: boolean
    /** Prazos da situação de compra em uso, ex.: "ativo até 6 meses, inativo depois de 12 meses" (#197). */
    prazosSituacao?: string
    historicoCompras?: PurchaseHistoryStatusDto
    /** O segmento tem regras de compra ignoradas por falta de histórico. */
    regrasCompraIgnoradas?: boolean
    /** "Comprou entre" ignorado por falta de histórico (#197). */
    periodoCompraIgnorado?: boolean
    /** "Cotação não fechada" sem histórico de compras: a saída por compra não foi aplicada. */
    cotacaoCompraIgnorada?: boolean
    classificador?: AudienceClassificadorDto | null
    /** Clientes que cada filtro preenchido tira do público (#197). */
    porFiltro?: Partial<Record<AppliedFilterKey, number>>
    /** Público por situação de compra (#197). */
    porSituacao?: Record<PurchaseStatus, number>
    /** Clientes que cada opção da situação de compra traria com os demais filtros (#197). */
    situacaoOpcoes?: Record<PurchaseStatus, number>
    /** Clientes por vendedor com os demais filtros (`vendedorId: null` = Bolsão, #197). */
    porVendedor?: Array<{ vendedorId: string | null; clientes: number }>
    /** A carteira de quem consulta restringe o público: o grupo "Carteira e vendedor" some (#197). */
    carteiraRestrita?: boolean
    faturamento?: RevenueStatusDto
}

/** Demanda prevista por produto da campanha (Cobertura do estoque, issue #125). */
export interface StockDemandDto extends PurchaseHistoryStatusDto {
    produtos: Array<{
        productId: string
        /** Total comprado em 12 meses por todo o segmento nas filiais do segmento; `null` = sem histórico. */
        total12m: number | null
    }>
}

/** Linha da prévia da lista importada. */
export type AudienceListRowStatus = "encontrado" | "nao_encontrado" | "fora_escopo" | "repetido" | "invalido"

export interface AudienceListPreviewDto {
    linhas: Array<{ linha: number; documento: string; status: AudienceListRowStatus; cliente: { id: string; razaoSocial: string } | null }>
    encontrados: number
}

/** Linha da prévia no formato da importação por planilha (encontrado = válida; o resto, erro com motivo). */
export interface AudienceListRowData {
    documento: string
    clientId: string | null
    razaoSocial: string | null
    situacao: AudienceListRowStatus
}

/**
 * Limite de 24 h do número de envio na Meta (`whatsapp_business_manager_messaging_limit` do número,
 * `messaging_limit_tier` antigo ou o da WABA, nessa ordem).
 */
export interface ChannelLimitDto {
    registrationId: string
    /** Nome do número de envio. */
    numero: string
    /** Valor da Meta (ex.: "TIER_1K"). */
    tier: string
    /** Destinatários distintos por 24 h; `null` = sem limite (`TIER_UNLIMITED`). */
    limite: number | null
    /** De onde veio o limite. */
    fonte: MessagingLimitSource
}

/** Formas de alocação disponíveis (ZC-90): "Agente Atendente" só com o agente ligado e a IA disponível. */
export interface AllocationOptionsDto {
    agente: { disponivel: boolean; motivo: string | null }
}

/** Templates aprovados do número de envio da empresa para a etapa WhatsApp. */
export interface CampaignTemplateListDto extends WhatsAppTemplateListDto {
    /** Nome do número de envio. */
    numero: string
}

/** Cidade da base de clientes sugerida no filtro do segmento. */
export interface CitySuggestion {
    cidade: string
    uf: string
    clientes: number
}

/* ---------- Tela "Clientes" da campanha ---------- */

export interface CampaignClientDto {
    clientId: string
    razaoSocial: string
    nomeFantasia: string | null
    /** `null` = cliente sem CNPJ/CPF. */
    documento: string | null
    filial: { id: string; nome: string } | null
    vendedor: { id: string; nome: string } | null
    contatado: boolean
    /** Motivo de não contato (situação atual); `null` quando contatado. */
    motivo: NotContactedReason | null
    respondeu: boolean
    leadId: string | null
    etapa: LeadStage | null
    convertido: boolean
    valor: number
    volumes: Record<string, number>
    /** Agente Classificador congelado na aprovação; `null` sem ele (desligado na aprovação). */
    classificador?: CampaignClientClassificadorDto | null
}

export interface CampaignClientClassificadorDto {
    classe: { nome: string; cor: string } | null
    motivo: import("@/features/classificador/constants").IndicationReason | null
    nota: number | null
}

export interface CampaignClientsDto {
    campanha: { id: string; codigo: string; nome: string; status: CampaignStatus }
    filtros: ReportFilters
    opcoes: ReportFilterOptions
    indicadoresVolume: VolumeIndicatorRef[]
    clientes: CampaignClientDto[]
}

/** Um cliente da lista "Clientes do público" (#197). */
export interface AudienceClientRowDto {
    id: string
    razaoSocial: string
    nomeFantasia: string | null
    cidade: string
    uf: string
    situacao: PurchaseStatus
    /** Dia `yyyy-MM-dd` da última compra. */
    ultimaCompra: string | null
    faturamento12m: number | null
    vendedor: { id: string; nome: string } | null
    /** Contatos com WhatsApp válido. */
    contatos: number
    /** Tirado à mão (a linha aparece riscada). */
    tirado: boolean
}

export interface AudienceClientsDto {
    /** Público (já sem os tirados à mão). */
    clientes: number
    contatos: number
    /** Todas as linhas da lista (inclui os tirados), já na ordem. */
    itens: AudienceClientRowDto[]
}

export interface CampaignRecipientRowDto {
    recipientId: string
    cliente: string | null
    contato: string | null
    numero: string
    /** `pending`, `sending`, `sent`, `failed`, `cancelled` ou `excluded`. */
    estado: string
    /** Confirmação da Meta depois do envio: `sent`, `delivered`, `read` ou `failed`. */
    entrega: string | null
    enviadoEm: string | null
    respondeuEm: string | null
    tentativas: number
    conteudo: string | null
    falha: string | null
    /** Primeira resposta do contato atribuída à campanha (mensagem de entrada com `campanhaId`). */
    resposta: { previa: string; em: string; conversationId: string } | null
}

export interface CampaignRecipientPageDto {
    destinatarios: CampaignRecipientRowDto[]
    proximo: string | null
}
