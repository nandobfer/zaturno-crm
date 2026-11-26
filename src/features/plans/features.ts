/**
 * Features do Zaturno que um benefício de plano pode limitar (ZC-12). Módulo PURO: tela e servidor.
 *
 * - `total`: quantidade atual da empresa (excluir/inativar libera a vaga).
 * - `mensal`: consumo dentro do ciclo mensal contado desde a entrada no plano.
 * - `diario`: consumo na janela de 24 h contada desde a entrada no plano.
 * - `preco`: só exibido (R$/mês), sem limitar nada.
 * - `gasto`: valor em R$ consumido no ciclo mensal (ZC-45, gasto com WhatsApp estimado pelos preços da integração Meta).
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
    "vaga_adicional",
] as const
export type PlanFeatureId = (typeof PLAN_FEATURE_IDS)[number]

export type PlanFeatureKind = "total" | "mensal" | "diario" | "preco" | "gasto"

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
    vaga_adicional: { id: "vaga_adicional", kind: "preco", label: "Vaga adicional de usuário", resource: "vaga adicional", min: 0, allowsUnlimited: false },
}

/** As features numéricas (limitáveis), na ordem do Meu plano. */
export const PLAN_LIMIT_FEATURE_IDS = PLAN_FEATURE_IDS.filter((id) => PLAN_FEATURES[id].kind !== "preco") as Exclude<PlanFeatureId, "vaga_adicional">[]
export type PlanLimitFeatureId = Exclude<PlanFeatureId, "vaga_adicional">

/** Features por período (contador em `company_plan_usage`). */
export type PlanPeriodFeatureId = Extract<PlanLimitFeatureId, "cotacoes_mes" | "campanhas_mes" | "destinatarios_mes" | "agente_conversas_mes" | "agente_conversas_dia">
/** Features de total (contadas ao vivo). */
export type PlanTotalFeatureId = Extract<PlanLimitFeatureId, "usuarios" | "clientes" | "filiais" | "numeros_whatsapp" | "instancias_whatsapp_web">
/** Features de gasto em R$ (consumo calculado no ciclo, fora de `company_plan_usage`). */
export type PlanSpendFeatureId = Extract<PlanLimitFeatureId, "gasto_whatsapp_mes">

export const isSpendFeature = (id: PlanFeatureId): id is PlanSpendFeatureId => PLAN_FEATURES[id].kind === "gasto"

export function isPeriodFeature(id: PlanFeatureId): id is PlanPeriodFeatureId {
    const kind = PLAN_FEATURES[id].kind
    return kind === "mensal" || kind === "diario"
}

export const PLAN_FEATURE_OPTIONS = PLAN_FEATURE_IDS.map((id) => ({ value: id, label: PLAN_FEATURES[id].label }))
