import type { PlanLimitFeatureId } from "@/features/plans/features"
import type { PlanDto, PublicPlanDto } from "@/features/plans/types"
import type { PlanBilling } from "./utils/cycle"

/** O que fica gravado em `companies.plano` (ZC-12). */
export interface CompanyPlanState {
    /** `null` = segue o plano padrão vigente. */
    escolhidoId: string | null
    /** Quem segue o padrão é sempre "mensal". */
    cobranca: PlanBilling
    /** Plano em vigor agora. */
    vigenteId: string | null
    /** Entrada no plano atual (início do ciclo). */
    desde: Date
    /** Plano desativado ou excluído: vale (pelo retrato gravado) até `ate`; depois a empresa volta ao padrão. */
    descontinuado: { plano: PlanDto; ate: Date } | null
}

export interface ResolvedCompanyPlan {
    /** `null` só quando não há plano nenhum cadastrado (sem limites). */
    plano: PlanDto | null
    escolhidoId: string | null
    cobranca: PlanBilling
    desde: Date
    descontinuadoAte: Date | null
    /** Estado a gravar quando a leitura encontrou algo vencido ou desatualizado. */
    correction: CompanyPlanState | null
}

export interface PlanUsageItemDto {
    feature: PlanLimitFeatureId
    label: string
    /** `null` = sem limite ("Ilimitado" ou não declarado no plano). */
    limite: number | null
    usado: number
    /** Janela do consumo (por mês/por dia); `null` nas features de total. */
    janela: { inicio: string; fim: string } | null
}

export interface CompanyPlanOverviewDto {
    plano: PublicPlanDto | null
    escolhidoId: string | null
    cobranca: PlanBilling
    ciclo: { inicio: string; fim: string }
    descontinuadoAte: string | null
    vagaAdicional: number | null
    uso: PlanUsageItemDto[]
    limiares: { alerta: number; critico: number }
}

export interface CompanyPlanCatalogDto {
    planos: PublicPlanDto[]
    atualId: string | null
}

/** Plano da empresa no detalhe da administração. */
export interface CompanyPlanAdminDto {
    escolhidoId: string | null
    cobranca: PlanBilling
    vigente: { id: string; nome: string } | null
    desde: string
    descontinuadoAte: string | null
    opcoes: Array<{ id: string; nome: string; ativo: boolean }>
}

export interface PlanLimitDetails {
    feature: PlanLimitFeatureId
    plano: string
    limite: number
    necessario: number
    saldo: number
}

/** Uso de uma feature de total, com os limiares do catálogo (indicador de filiais em Cadastros › Empresa). */
export interface PlanTotalUsageDto {
    item: PlanUsageItemDto
    limiares: { alerta: number; critico: number }
}

/** Selo do plano no cartão do hub (ZC-12): o plano que vale agora e, se descontinuado, até quando (ISO). */
export interface CompanyPlanBadgeDto {
    id: string
    nome: string
    descontinuadoAte: string | null
}
