/**
 * Agente Classificador (issue #45) — constantes PURAS (servidor e cliente). Nada de ramo de negócio aqui:
 * sinais, pesos, classes, cortes, famílias e produtos afins são dados de cada empresa.
 */

export const CLASSIFICADOR_SIGNALS = ["recencia", "frequencia", "valor", "variedade", "resposta"] as const
export type ClassificadorSignal = (typeof CLASSIFICADOR_SIGNALS)[number]

export const SIGNAL_LABELS: Record<ClassificadorSignal, string> = {
    recencia: "Recência",
    frequencia: "Frequência",
    valor: "Valor",
    variedade: "Variedade",
    resposta: "Resposta a campanhas",
}

export const SIGNAL_HINTS: Record<ClassificadorSignal, string> = {
    recencia: "Dias desde a última compra (menos dias, mais pontos)",
    frequencia: "Número de compras na janela",
    valor: "Valor total comprado na janela",
    variedade: "Número de famílias ou de produtos diferentes comprados na janela",
    resposta: "Proporção das campanhas recebidas na janela que o cliente respondeu",
}

export type SignalWeights = Record<ClassificadorSignal, number>

/** O que a Variedade conta: famílias distintas (padrão) ou produtos distintos do catálogo. */
export const VARIETY_BASES = ["familias", "produtos"] as const
export type VarietyBase = (typeof VARIETY_BASES)[number]
export const DEFAULT_VARIETY_BASE: VarietyBase = "familias"
export const VARIETY_BASE_LABELS: Record<VarietyBase, string> = { familias: "Famílias", produtos: "Produtos" }
export const VARIETY_BASE_HINT = "Famílias: grupos de produto distintos (atributo Família do Agente Atendente ou categoria). Produtos: SKUs distintos do catálogo."

export const DEFAULT_WEIGHTS: SignalWeights = { recencia: 30, frequencia: 30, valor: 30, variedade: 10, resposta: 0 }

export const ANALYSIS_WINDOWS = [6, 12, 24] as const
export type AnalysisWindow = (typeof ANALYSIS_WINDOWS)[number]
export const DEFAULT_ANALYSIS_WINDOW: AnalysisWindow = 12

export const CLASSES_MIN = 2
export const CLASSES_MAX = 6
export const CLASS_NAME_MIN = 2
export const CLASS_NAME_MAX = 30

/** Valor do filtro para a classe fixa "Sem classe" (cliente sem compra na janela). */
export const NO_CLASS = "sem_classe"
export const NO_CLASS_LABEL = "Sem classe"

export const DEFAULT_CLASSES = [
    { nome: "Ouro", cor: "amarelo", notaMin: 70 },
    { nome: "Prata", cor: "cinza", notaMin: 40 },
    { nome: "Bronze", cor: "laranja", notaMin: 0 },
] as const

export const REPURCHASE_STATUSES = ["sem_ciclo", "aguardando", "momento", "atrasado"] as const
export type RepurchaseStatus = (typeof REPURCHASE_STATUSES)[number]

export const REPURCHASE_LABELS: Record<RepurchaseStatus, string> = {
    sem_ciclo: "Sem ciclo",
    aguardando: "Aguardando",
    momento: "Momento de recompra",
    atrasado: "Atrasado",
}

/** Situações que contam como "no momento de comprar" (Oportunidades e motivos de produto/família). */
export const DUE_STATUSES: readonly RepurchaseStatus[] = ["momento", "atrasado"]

export const REPURCHASE_PERIODS = [12, 24] as const
export type RepurchasePeriod = (typeof REPURCHASE_PERIODS)[number]
/**
 * `minimoCompras`: dias diferentes com compra no período para o cliente ter ciclo (abaixo disso, "sem
 * histórico suficiente"). Vale para a frequência calculada pelo CRM.
 */
export const DEFAULT_REPURCHASE = { periodoMeses: 12 as RepurchasePeriod, tolerancia: 20, minimoCompras: 2 }
export const TOLERANCE_MAX = 50
export const MIN_PURCHASES_MAX = 12

/** Motivos de indicação, na ordem de precedência (vale o primeiro). */
export const INDICATION_REASONS = ["recompra_produto", "compra_familia", "afinidade"] as const
export type IndicationReason = (typeof INDICATION_REASONS)[number]

export const INDICATION_LABELS: Record<IndicationReason, string> = {
    recompra_produto: "Recompra do produto",
    compra_familia: "Compra a família",
    afinidade: "Afinidade",
}

export const CLASSIFICADOR_TABS = ["sinais", "classes", "recompra", "indicacao"] as const
export type ClassificadorTab = (typeof CLASSIFICADOR_TABS)[number]

export const CLASSIFICADOR_TAB_LABELS: Record<ClassificadorTab, string> = {
    sinais: "Sinais e pesos",
    classes: "Classes",
    recompra: "Recompra",
    indicacao: "Indicação",
}

export const CLASSIFICADOR_AUDIT_ENTITY = "AgenteClassificador"
export const AFFINITY_AUDIT_ENTITY = "ProdutoAfim"

/** Eventos no canal da empresa (payload mínimo). */
export const CLASSIFICADOR_CLASSIFIED_EVENT = "classificador-classified"
export const CLASSIFICADOR_SETTINGS_EVENT = "classificador-settings-updated"
export const CLASSIFICADOR_AFFINITIES_EVENT = "classificador-affinities-updated"

export const AI_SUGGESTED_LABEL_SAVE = "Sugerido pela IA — revise antes de salvar."
export const AI_SUGGESTED_LABEL_ACTIVATE = "Sugerido pela IA — revise antes de ativar."

export const RECLASSIFYING_MESSAGE = "A base está sendo reclassificada. Isso pode levar alguns minutos."
export const ENABLED_MESSAGE = "Agente Classificador ligado. A base está sendo classificada. Isso pode levar alguns minutos."
export const DISABLED_MESSAGE = "Agente Classificador desligado."
export const NO_PRODUCT_HISTORY_MESSAGE = "Nenhum produto desta campanha tem histórico de compras. O Classificador indica só por família e afinidade."
export const INDICATION_DISABLED_MESSAGE = "Escolha a oferta ou os produtos para ver os indicados."

/** Execução travada há mais que isto é considerada abandonada (queda do processo). */
export const CLASSIFICATION_STALE_MS = 30 * 60_000
/** Histórico de compras guardado no CRM (o maior período da recompra e da janela). */
export const PURCHASE_HISTORY_MONTHS = 24
