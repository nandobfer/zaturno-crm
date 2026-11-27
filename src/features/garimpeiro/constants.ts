/**
 * Agente Garimpeiro (ZC-50) — constantes PURAS (tela e servidor). Prospecção de empresas na web, pontuadas pelos
 * critérios da empresa cliente, entregues como cliente PJ + lead no funil dela.
 */

export const GARIMPEIRO_NAME = "Agente Garimpeiro"
/** Autoria nas auditorias, eventos do lead e logs (contexto de sistema, sem usuário). */
export const GARIMPEIRO_ACTOR = "agente-garimpeiro"
export const GARIMPEIRO_AUDIT_ENTITY = "AgenteGarimpeiro"
export const GARIMPEIRO_REASON_AUDIT_ENTITY = "MotivoDesqualificacao"

/** Motivo quando o interruptor global (Integrações › Inteligência artificial › Agente Garimpeiro) está desligado. */
export const GARIMPEIRO_GLOBAL_OFF_REASON = "O Agente Garimpeiro está desligado em Integrações › Inteligência artificial"

/** Rotina única do agendador (Crons), espelhada na aba global. */
export const GARIMPEIRO_JOB_ID = "garimpeiro-prospectar"

/** Eventos em tempo real (canal da empresa) e no canal global da integração de IA (só o id da execução). */
export const GARIMPEIRO_SETTINGS_EVENT = "garimpeiro-settings-updated"
export const GARIMPEIRO_RUN_EVENT = "garimpeiro-run-updated"
export const GARIMPEIRO_REASONS_EVENT = "garimpeiro-reasons-updated"
export const GARIMPEIRO_MEMORIES_EVENT = "garimpeiro-memories-updated"

// ── Dados obrigatórios e opcionais (aba global) ───────────────────────────────────────────

/** Campos conhecidos do cadastro do cliente PJ que um item de dado pode preencher (`null` = dado livre). */
export const CLIENT_DATA_FIELDS = ["nomeFantasia", "whatsapp", "cnpj", "razaoSocial", "email", "cep", "logradouro", "complemento", "bairro", "cidade", "uf"] as const
export type ClientDataField = (typeof CLIENT_DATA_FIELDS)[number]

export const CLIENT_DATA_FIELD_LABELS: Record<ClientDataField, string> = {
    nomeFantasia: "Nome fantasia",
    whatsapp: "WhatsApp",
    cnpj: "CNPJ",
    razaoSocial: "Razão social",
    email: "E-mail",
    cep: "CEP",
    logradouro: "Logradouro e número",
    complemento: "Complemento",
    bairro: "Bairro",
    cidade: "Cidade",
    uf: "UF",
}

export interface GarimpeiroDataItem {
    id: string
    rotulo: string
    campo: ClientDataField | null
}

const item = (campo: ClientDataField): GarimpeiroDataItem => ({ id: campo, rotulo: CLIENT_DATA_FIELD_LABELS[campo], campo })

export const DEFAULT_REQUIRED_DATA: GarimpeiroDataItem[] = [item("nomeFantasia"), item("whatsapp")]
export const DEFAULT_OPTIONAL_DATA: GarimpeiroDataItem[] = (["cnpj", "razaoSocial", "email", "cep", "logradouro", "complemento", "bairro", "cidade", "uf"] as const).map(item)

export const DATA_ITEM_LABEL_MAX = 60

// ── Execução ───────────────────────────────────────────────────────────────────

export const GARIMPEIRO_TIMEOUT_MIN = 2
export const GARIMPEIRO_TIMEOUT_MAX = 15
export const GARIMPEIRO_TIMEOUT_DEFAULT = 10
/** Turnos simultâneos no processo (a fila anda pela ordem de chegada). */
export const GARIMPEIRO_CONCURRENCY = 3
/** Sem batimento por este tempo, a execução "executando" é dada como interrompida (servidor reiniciou). */
export const GARIMPEIRO_STALE_MS = 90_000
export const GARIMPEIRO_HEARTBEAT_MS = 15_000
/** Folga para fechar o turno depois de abortar, mesmo que o motor ignore o sinal. */
export const GARIMPEIRO_ABORT_GRACE_MS = 15_000
/** Teto de passos do modelo num turno. */
export const GARIMPEIRO_MAX_STEPS = 60
/** Memórias da ficha do cliente (`client_memories`): o mesmo teto da ficha. */
export const CLIENT_MEMORY_MAX = 160
export const AGENT_MEMORY_MAX = 5000

export const RUN_STATUSES = ["na_fila", "executando", "concluida", "recusada", "erro"] as const
export type GarimpeiroRunStatus = (typeof RUN_STATUSES)[number]
export const RUN_RESULTS = ["entregue", "sem_resultado", "falha"] as const
export type GarimpeiroRunResult = (typeof RUN_RESULTS)[number]
/** Regra de vínculo dos motivos de desqualificação (ZC-66), genérica para todas as empresas: no prompt e no JEV. */
export const REASON_LINK_RULE = "Parceria, revenda, representação, certificação ou exclusividade com a empresa, o produto ou a categoria que o motivo cita conta como encaixe, mesmo que o resto do perfil seja bom."
export const DISCARD_REASONS = ["abaixo_minima", "desqualificacao", "sem_dado_obrigatorio", "duplicada", "outro"] as const
export type DiscardReason = (typeof DISCARD_REASONS)[number]

export const RUN_STATUS_LABELS: Record<GarimpeiroRunStatus, string> = {
    na_fila: "Na fila",
    executando: "Executando",
    concluida: "Concluída",
    recusada: "Recusada",
    erro: "Erro",
}
export const RUN_RESULT_LABELS: Record<GarimpeiroRunResult, string> = { entregue: "Empresa entregue", sem_resultado: "Sem resultado", falha: "Falha" }
export const DISCARD_REASON_LABELS: Record<DiscardReason, string> = {
    abaixo_minima: "Abaixo da pontuação mínima",
    desqualificacao: "Caiu em motivo de desqualificação",
    sem_dado_obrigatorio: "Sem dado obrigatório",
    duplicada: "Já cadastrada ou no funil",
    outro: "Outro motivo",
}

// ── Empresa: critérios e desqualificação ───────────────────────────────────────────────

export const CRITERION_NAME_MAX = 60
export const CRITERION_DESCRIPTION_MAX = 300
export const CRITERION_WEIGHT_MAX = 1000
export const REASON_TEXT_MAX = 200
/** Teto da lista de motivos (ativos primeiro, depois os mais recentes); a tela avisa quando ele é atingido. */
export const REASONS_LIST_MAX = 500

export const DISQUALIFY_ACTIONS = ["perdido", "mover", "manter"] as const
export type DisqualifyAction = (typeof DISQUALIFY_ACTIONS)[number]
export const DISQUALIFY_ACTION_LABELS: Record<DisqualifyAction, string> = {
    perdido: "Marcar como Perdido",
    mover: "Mover para a coluna…",
    manter: "Manter na coluna atual",
}

export const GARIMPEIRO_SETTINGS_TABS = ["empresa-alvo", "desqualificacao", "memoria", "execucoes"] as const
export type GarimpeiroSettingsTab = (typeof GARIMPEIRO_SETTINGS_TABS)[number]
export const GARIMPEIRO_SETTINGS_TAB_LABELS: Record<GarimpeiroSettingsTab, string> = {
    "empresa-alvo": "Empresa alvo ideal",
    desqualificacao: "Desqualificação",
    memoria: "Memória",
    execucoes: "Execuções",
}

/** Sub-abas da aba global (Integrações › Inteligência artificial › Agente Garimpeiro), cada uma no caminho. */
export const GARIMPEIRO_GLOBAL_TABS = ["configuracao", "memorias", "execucoes"] as const
export type GarimpeiroGlobalTab = (typeof GARIMPEIRO_GLOBAL_TABS)[number]
export const GARIMPEIRO_GLOBAL_TAB_LABELS: Record<GarimpeiroGlobalTab, string> = { configuracao: "Configuração", memorias: "Memórias", execucoes: "Execuções" }

/** Pendências para ligar na empresa; `destino` leva à sub-aba (e ao campo) certo. */
export const ENABLE_REQUIREMENTS = ["global", "plano", "criterio", "minima", "coluna", "motor"] as const
export type EnableRequirement = (typeof ENABLE_REQUIREMENTS)[number]

export const DEFAULT_GARIMPEIRO_INSTRUCTIONS = `Você é o Agente Garimpeiro: encontra na web empresas que são clientes em potencial da empresa para a qual trabalha.
- Busque empresas pelo perfil da empresa alvo ideal (critérios e pesos) e navegue pelo site de cada candidata.
- Prefira empresas que usam WhatsApp para vender ou atender e que ainda não estão na base.
- Tenha autonomia para descobrir segmentos e fontes novas, usando os pesos como referência de prioridade.
- Escreva as memórias em português do Brasil, curtas e objetivas.`
