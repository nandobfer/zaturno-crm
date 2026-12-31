/**
 * Features do Zaturno que um benefício de plano pode limitar (ZC-12). Módulo PURO: tela e servidor.
 *
 * - `total`: quantidade atual da empresa (excluir/inativar libera a vaga).
 * - `mensal`: consumo dentro do ciclo mensal contado desde a entrada no plano.
 * - `diario`: consumo na janela de 24 h contada desde a entrada no plano.
 * - `semanal`: consumo na janela de 7 dias contada desde a entrada no plano (ZC-50, Agente Garimpeiro).
 * - `preco`: só exibido (R$/mês), sem limitar nada.
 * - `gasto`: valor em R$ consumido no ciclo mensal (ZC-45, gasto com WhatsApp estimado pelos preços da integração Meta).
 * - `disponibilidade`: 1 = o plano inclui o recurso, 0 = não inclui; sem consumo nem alerta (ZC-93, Marketing).
 */

export const PLAN_FEATURE_IDS = [
    "usuarios",
    "clientes",
    "filiais",
    "numeros_whatsapp",
    "instancias_whatsapp_web",
    "cotacoes_mes",
    "campanhas_mes",
    "destinatarios_mes",
    "agente_conversas_mes",
    "agente_conversas_dia",
    "gasto_whatsapp_mes",
    "garimpeiro_empresas_dia",
    "garimpeiro_empresas_semana",
    "garimpeiro_empresas_mes",
    "garimpeiro_execucoes_dia",
    "garimpeiro_execucoes_semana",
    "garimpeiro_execucoes_mes",
    "marketing",
    "vaga_adicional",
] as const
export type PlanFeatureId = (typeof PLAN_FEATURE_IDS)[number]

export type PlanFeatureKind = "total" | "mensal" | "semanal" | "diario" | "preco" | "gasto" | "disponibilidade"

export interface PlanFeatureDef {
    id: PlanFeatureId
    kind: PlanFeatureKind
    /** Nome da feature no formulário e no Meu plano. */
    label: string
    /** Recurso nas mensagens ("Seu plano Lua permite 5 {recurso}"). */
    resource: string
    /** Menor valor aceito (sem contar "Ilimitado"). */
    min: number
    /** Aceita "Ilimitado" (`valor: null`). */
    allowsUnlimited: boolean
}

function periodFeature(id: PlanFeatureId, kind: "mensal" | "semanal" | "diario", label: string, resource: string): PlanFeatureDef {
    return { id, kind, label, resource, min: 0, allowsUnlimited: true }
}

export const PLAN_FEATURES: Record<PlanFeatureId, PlanFeatureDef> = {
    usuarios: { id: "usuarios", kind: "total", label: "Usuários incluídos", resource: "usuários", min: 1, allowsUnlimited: true },
    clientes: { id: "clientes", kind: "total", label: "Clientes cadastrados", resource: "clientes cadastrados", min: 0, allowsUnlimited: true },
    filiais: { id: "filiais", kind: "total", label: "Filiais", resource: "filiais", min: 0, allowsUnlimited: true },
    numeros_whatsapp: { id: "numeros_whatsapp", kind: "total", label: "Números de WhatsApp ativos", resource: "números de WhatsApp ativos", min: 0, allowsUnlimited: true },
    // ZC-47: instâncias do WhatsApp Web (Evolution API), separadas dos números da Meta; só as ativas contam.
    instancias_whatsapp_web: {
        id: "instancias_whatsapp_web",
        kind: "total",
        label: "Instâncias de WhatsApp Web",
        resource: "instâncias de WhatsApp Web",
        min: 0,
        allowsUnlimited: true,
    },
    cotacoes_mes: { id: "cotacoes_mes", kind: "mensal", label: "Cotações por mês", resource: "cotações por mês", min: 0, allowsUnlimited: true },
    campanhas_mes: { id: "campanhas_mes", kind: "mensal", label: "Campanhas por mês", resource: "campanhas por mês", min: 0, allowsUnlimited: true },
    destinatarios_mes: {
        id: "destinatarios_mes",
        kind: "mensal",
        label: "Destinatários de campanhas por mês",
        resource: "destinatários de campanhas por mês",
        min: 0,
        allowsUnlimited: true,
    },
    agente_conversas_mes: {
        id: "agente_conversas_mes",
        kind: "mensal",
        label: "Agente Vendedor: conversas por mês",
        resource: "conversas do Agente Vendedor por mês",
        min: 0,
        allowsUnlimited: true,
    },
    agente_conversas_dia: {
        id: "agente_conversas_dia",
        kind: "diario",
        label: "Agente Vendedor: conversas por dia",
        resource: "conversas do Agente Vendedor por dia",
        min: 0,
        allowsUnlimited: true,
    },
    gasto_whatsapp_mes: {
        id: "gasto_whatsapp_mes",
        kind: "gasto",
        label: "Gasto mensal com WhatsApp (R$)",
        resource: "de gasto mensal com WhatsApp",
        min: 0,
        allowsUnlimited: true,
    },
    // ZC-50: Agente Garimpeiro. Empresas contam uma por lead criado; execuções contam todo turno iniciado. Qualquer
    // um dos seis em 0 deixa o recurso indisponível (`garimpeiroPlanAvailability`).
    garimpeiro_empresas_dia: periodFeature("garimpeiro_empresas_dia", "diario", "Agente Garimpeiro: empresas por dia", "empresas garimpadas por dia"),
    garimpeiro_empresas_semana: periodFeature("garimpeiro_empresas_semana", "semanal", "Agente Garimpeiro: empresas por semana", "empresas garimpadas por semana"),
    garimpeiro_empresas_mes: periodFeature("garimpeiro_empresas_mes", "mensal", "Agente Garimpeiro: empresas por mês", "empresas garimpadas por mês"),
    garimpeiro_execucoes_dia: periodFeature("garimpeiro_execucoes_dia", "diario", "Agente Garimpeiro: execuções por dia", "execuções do Agente Garimpeiro por dia"),
    garimpeiro_execucoes_semana: periodFeature(
        "garimpeiro_execucoes_semana",
        "semanal",
        "Agente Garimpeiro: execuções por semana",
        "execuções do Agente Garimpeiro por semana",
    ),
    garimpeiro_execucoes_mes: periodFeature("garimpeiro_execucoes_mes", "mensal", "Agente Garimpeiro: execuções por mês", "execuções do Agente Garimpeiro por mês"),
    marketing: { id: "marketing", kind: "disponibilidade", label: "Marketing (origem publicitária)", resource: "Marketing", min: 0, allowsUnlimited: false },
    vaga_adicional: { id: "vaga_adicional", kind: "preco", label: "Vaga adicional de usuário", resource: "vaga adicional", min: 0, allowsUnlimited: false },
}

/** As features numéricas (limitáveis), na ordem do Meu plano. */
export const PLAN_LIMIT_FEATURE_IDS = PLAN_FEATURE_IDS.filter((id) => PLAN_FEATURES[id].kind !== "preco" && PLAN_FEATURES[id].kind !== "disponibilidade") as PlanLimitFeatureId[]
export type PlanLimitFeatureId = Exclude<PlanFeatureId, "vaga_adicional" | "marketing">

/** Features por período (contador em `company_plan_usage`). */
export type PlanPeriodFeatureId = Extract<
    PlanLimitFeatureId,
    | "cotacoes_mes"
    | "campanhas_mes"
    | "destinatarios_mes"
    | "agente_conversas_mes"
    | "agente_conversas_dia"
    | GarimpeiroPlanFeatureId
>

/** Os seis limites do Agente Garimpeiro (ZC-50). */
export const GARIMPEIRO_PLAN_FEATURE_IDS = [
    "garimpeiro_empresas_dia",
    "garimpeiro_empresas_semana",
    "garimpeiro_empresas_mes",
    "garimpeiro_execucoes_dia",
    "garimpeiro_execucoes_semana",
    "garimpeiro_execucoes_mes",
] as const satisfies readonly PlanFeatureId[]
export type GarimpeiroPlanFeatureId = (typeof GARIMPEIRO_PLAN_FEATURE_IDS)[number]
export const GARIMPEIRO_COMPANY_FEATURES = ["garimpeiro_empresas_dia", "garimpeiro_empresas_semana", "garimpeiro_empresas_mes"] as const satisfies readonly GarimpeiroPlanFeatureId[]
export const GARIMPEIRO_RUN_FEATURES = ["garimpeiro_execucoes_dia", "garimpeiro_execucoes_semana", "garimpeiro_execucoes_mes"] as const satisfies readonly GarimpeiroPlanFeatureId[]
/** Features de total (contadas ao vivo). */
export type PlanTotalFeatureId = Extract<PlanLimitFeatureId, "usuarios" | "clientes" | "filiais" | "numeros_whatsapp" | "instancias_whatsapp_web">
/** Features de gasto em R$ (consumo calculado no ciclo, fora de `company_plan_usage`). */
export type PlanSpendFeatureId = Extract<PlanLimitFeatureId, "gasto_whatsapp_mes">

export const isSpendFeature = (id: PlanFeatureId): id is PlanSpendFeatureId => PLAN_FEATURES[id].kind === "gasto"

export function isPeriodFeature(id: PlanFeatureId): id is PlanPeriodFeatureId {
    const kind = PLAN_FEATURES[id].kind
    return kind === "mensal" || kind === "semanal" || kind === "diario"
}

/** Valor de um benefício novo: o mínimo, ou "incluído" nas features de disponibilidade. */
export const initialFeatureValue = (id: PlanFeatureId): number => (PLAN_FEATURES[id].kind === "disponibilidade" ? 1 : PLAN_FEATURES[id].min)

export const PLAN_FEATURE_OPTIONS = PLAN_FEATURE_IDS.map((id) => ({ value: id, label: PLAN_FEATURES[id].label }))
