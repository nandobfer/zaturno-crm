/** Constantes de campanhas compartilhadas por modelo, API e telas (sem Mongoose). */

/**
 * `ativa` nunca é gravada: é a situação de uma campanha `concluida` (envios terminados) que ainda está
 * dentro do período (data fim no futuro). Passada a data fim, ela aparece como `concluida` ("Encerrada").
 * Ver `utils/campaign-situation.ts`.
 */
export const CAMPAIGN_STATUSES = ["rascunho", "aguardando_aprovacao", "agendada", "em_disparo", "pausada", "ativa", "concluida", "abortada"] as const
export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number]

export const CAMPAIGN_STATUS_LABEL: Record<CampaignStatus, string> = {
    rascunho: "Rascunho",
    aguardando_aprovacao: "Aguardando aprovação",
    agendada: "Agendada",
    em_disparo: "Em envio",
    pausada: "Pausada",
    ativa: "Ativa",
    concluida: "Encerrada",
    abortada: "Abortada",
}

/** Edição de tudo em Rascunho e Agendada; em Aguardando aprovação, só quem submeteu (#293). */
export const EDITABLE_STATUSES: readonly CampaignStatus[] = ["rascunho", "agendada"]

/**
 * Situações em andamento que aceitam uma alteração de alguns campos, com aprovação (#293). `ativa` é a
 * situação exibida de uma `concluida` com o período vigente.
 */
export const CHANGE_STATUSES: readonly CampaignStatus[] = ["em_disparo", "pausada", "ativa"]

/** Opção do filtro Status da lista: campanhas com alteração aguardando aprovação (não é um status gravado). */
export const PENDING_CHANGE_FILTER = "alteracao_pendente" as const
export const PENDING_CHANGE_LABEL = "Alteração aguardando aprovação"
export const CAMPAIGN_STATUS_FILTERS = [...CAMPAIGN_STATUSES, PENDING_CHANGE_FILTER] as const
export type CampaignStatusFilter = (typeof CAMPAIGN_STATUS_FILTERS)[number]
export const CAMPAIGN_STATUS_FILTER_LABEL: Record<CampaignStatusFilter, string> = { ...CAMPAIGN_STATUS_LABEL, [PENDING_CHANGE_FILTER]: PENDING_CHANGE_LABEL }

export const DEFAULT_WINDOW = { de: "08:30", ate: "17:30" } as const
export const DEFAULT_RATE = 8
export const MIN_RATE = 2
export const MAX_RATE = 20

/**
 * Tempo de reserva da conversa (issue #245): horas que a vendedora tem para responder o cliente da campanha
 * antes de a conversa ir ao Bolsão. Campanhas sem o campo (aprovadas antes) usam o padrão.
 */
export const RESERVATION_HOURS_DEFAULT = 24
export const RESERVATION_HOURS_MIN = 1
export const RESERVATION_HOURS_MAX = 72
export const RESERVATION_HOURS_MESSAGE = `Informe entre ${RESERVATION_HOURS_MIN} e ${RESERVATION_HOURS_MAX} horas.`

/**
 * Responsáveis pelas respostas (ZC-90): `agente` = o Agente Atendente atende primeiro e passa ao vendedor pela regra
 * da carteira (sem responsável nem reserva no envio). Só com o agente ligado e a IA disponível.
 */
export const ALLOCATION_MODES = ["filial", "manual", "agente"] as const
export type AllocationMode = (typeof ALLOCATION_MODES)[number]

export const ALLOCATION_MODE_LABEL: Record<AllocationMode, string> = {
    filial: "Por filial (vendedor do cliente)",
    manual: "Manual",
    agente: "Agente Atendente",
}

export const ALLOCATION_MODE_HELP: Record<AllocationMode, string> = {
    filial: "Cada resposta vai para o vendedor responsável pelo cliente.",
    manual: "Os contatos são distribuídos em rodízio entre os vendedores escolhidos.",
    agente: "As respostas são atendidas primeiro pelo Agente Atendente, que passa ao vendedor quando necessário.",
}

/** Tempo de reserva no modo `agente`: a conversa não é reservada. */
export const RESERVATION_NOT_APPLICABLE = "Não se aplica (Agente Atendente)"

export const SALES_AGENT_UNAVAILABLE = "SALES_AGENT_UNAVAILABLE"
export const SALES_AGENT_UNAVAILABLE_MESSAGE = "O Agente Atendente não está disponível nesta empresa: ligue o agente (com o serviço de IA disponível) ou escolha outra forma de alocação."

export const REGRAS_MAX = 2000

/** O que a campanha divulga: uma oferta cadastrada, produtos avulsos (preço cheio) ou nada. */
export const CAMPAIGN_OFFER_MODES = ["oferta", "produtos", "nenhuma"] as const
export type CampaignOfferMode = (typeof CAMPAIGN_OFFER_MODES)[number]

export const CAMPAIGN_OFFER_MODE_LABEL: Record<CampaignOfferMode, string> = {
    oferta: "Oferta",
    produtos: "Produtos avulsos",
    nenhuma: "Sem oferta",
}

/** Faixas da frequência média de compra (dias entre compras no período de análise). */
export const FREQUENCY_BANDS = ["ate30", "31_60", "61_90", "91_180", "acima180", "sem_historico"] as const
export type FrequencyBand = (typeof FREQUENCY_BANDS)[number]

export const FREQUENCY_BAND_LABEL: Record<FrequencyBand, string> = {
    ate30: "Até 30 dias",
    "31_60": "31 a 60 dias",
    "61_90": "61 a 90 dias",
    "91_180": "91 a 180 dias",
    acima180: "Acima de 180 dias",
    sem_historico: "Sem histórico suficiente",
}

export const FREQUENCY_PERIODS = [12, 24] as const

/** Faixa de uma frequência média em dias; sem frequência (nula/zero) = sem histórico suficiente. */
export function frequencyBand(dias: number | null | undefined): FrequencyBand {
    if (typeof dias !== "number" || !(dias > 0)) return "sem_historico"
    if (dias <= 30) return "ate30"
    if (dias <= 60) return "31_60"
    if (dias <= 90) return "61_90"
    if (dias <= 180) return "91_180"
    return "acima180"
}

/** Lista de clientes importada por planilha (CNPJ/CPF): o mesmo limite de linhas da importação. */
export const AUDIENCE_LIST_MAX = 5000
/** Cabeçalho do modelo da lista — o mesmo da "Lista para campanha" exportada em Clientes. */
export const AUDIENCE_LIST_HEADERS = { documento: "CNPJ/CPF", cliente: "Cliente (opcional)" } as const

/** Ações da alteração de campanha em andamento (#293): só o histórico, nunca a aprovação da campanha. */
export const CAMPAIGN_CHANGE_ACTIONS = [
    "alteracao_enviar",
    "alteracao_aprovar",
    "alteracao_autoaprovar",
    "alteracao_devolver",
    "alteracao_retirar",
    "alteracao_descartar_abortada",
    "alteracao_descartar_encerrada",
] as const
export type CampaignChangeAction = (typeof CAMPAIGN_CHANGE_ACTIONS)[number]

export const CAMPAIGN_APPROVAL_ACTIONS = ["submeter", "aprovar", "autoaprovar", "devolver", "retirar", "alterar_em_aprovacao", ...CAMPAIGN_CHANGE_ACTIONS] as const
export type CampaignApprovalAction = (typeof CAMPAIGN_APPROVAL_ACTIONS)[number]

export const CAMPAIGN_HISTORY_LABEL: Record<CampaignApprovalAction | "criar", string> = {
    criar: "Criada",
    submeter: "Enviada para aprovação",
    aprovar: "Aprovada",
    autoaprovar: "Autoaprovada",
    devolver: "Devolvida",
    retirar: "Retirada da aprovação",
    alterar_em_aprovacao: "Campanha alterada durante a aprovação",
    alteracao_enviar: "Alteração enviada para aprovação",
    alteracao_aprovar: "Alteração aprovada",
    alteracao_autoaprovar: "Alteração autoaprovada",
    alteracao_devolver: "Alteração devolvida",
    alteracao_retirar: "Alteração retirada",
    alteracao_descartar_abortada: "Alteração descartada: campanha abortada",
    alteracao_descartar_encerrada: "Alteração descartada: campanha encerrada",
}

/** Justificativa da autoaprovação (quem criou ou submeteu aprova a própria campanha). */
export const SELF_APPROVAL_MIN = 10

/* ---------- Status das metas (ritmo esperado) ---------- */

export const GOAL_STATUSES = ["nao_iniciada", "no_ritmo", "abaixo_ritmo", "atingida", "nao_atingida", "aguardando"] as const
export type GoalStatus = (typeof GOAL_STATUSES)[number]

export const GOAL_STATUS_LABEL: Record<GoalStatus, string> = {
    nao_iniciada: "Não iniciada",
    no_ritmo: "No ritmo",
    abaixo_ritmo: "Abaixo do ritmo",
    atingida: "Atingida",
    nao_atingida: "Não atingida",
    aguardando: "Aguardando o realizado",
}

export const GOAL_STATUS_TONE: Record<GoalStatus, "neutral" | "success" | "warning" | "danger" | "info" | "brand"> = {
    nao_iniciada: "neutral",
    no_ritmo: "info",
    abaixo_ritmo: "warning",
    atingida: "success",
    nao_atingida: "danger",
    aguardando: "neutral",
}
