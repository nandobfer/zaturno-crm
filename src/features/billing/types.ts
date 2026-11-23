import type { PaymentGatewayId } from "@/lib/payments/types"

/** DTOs da cobrança (ZC-23). Nada aqui conhece o provedor. */

export type BillingCycleDto = "mensal" | "anual"
export type BillingSubscriptionStateDto = "ativa" | "em_retentativa" | "cancelada" | "encerrada"

export interface BillingSubscriptionDto {
    id: string
    tipo: "plano" | "vagas"
    planoId: string
    planoNome: string
    ciclo: BillingCycleDto
    quantidade: number
    valorCentavos: number
    /** Preço contratado por vaga (blocos de vagas). */
    precoUnitarioCentavos: number
    estado: BillingSubscriptionStateDto
    periodoInicio: string
    periodoFim: string
    proximaCobranca: string | null
    /** Cancelamento agendado para o fim do período (ainda vale até lá). */
    cancelamentoAgendadoPara: string | null
    /** Dá para desfazer o agendamento ("Manter vagas"/"Manter assinatura") — até o envio ao gateway. */
    podeDesfazer: boolean
    /** Fim do acesso depois do cancelamento. */
    acessoAte: string | null
    causa: string | null
    trocaPendente: { planoId: string; planoNome: string; vigenteEm: string | null } | null
}

export interface BillingDataDto {
    razaoSocial: string
    /** Formatado (00.000.000/0000-00). */
    cnpj: string
    email: string
    /** Formatado ((00) 00000-0000). */
    celular: string
}

export interface BillingEndedNoticeDto {
    causa: string | null
    em: string
}

export interface BillingStateDto {
    /** Gateway configurado e webhook registrado: os botões de assinar, vagas, cancelar e portal aparecem. */
    disponivel: boolean
    /** `company_plan.manage` ou quem criou a empresa no autocadastro (D24). */
    podeGerenciar: boolean
    /** Assinatura do plano em vigor (inclui cancelada até o fim do período). */
    assinatura: BillingSubscriptionDto | null
    /** Encerramento recente por corte imediato (retentativas esgotadas, reembolso, contestação). */
    encerramento: BillingEndedNoticeDto | null
    /** Blocos de vagas ainda dentro do acesso. */
    vagas: BillingSubscriptionDto[]
    dadosCobranca: BillingDataDto | null
    /** Plano definido pela administração (vale sobre a assinatura). */
    sobreposto: boolean
}

export interface CheckoutStartedDto {
    url: string
    intencaoId: string
}

export type CheckoutReturnStatus = "processando" | "ativada" | "nao_concluido" | "falha"

export interface CheckoutReturnDto {
    status: CheckoutReturnStatus
    tipo: "plano" | "vagas"
    /** "Tentar de novo" leva de volta ao mesmo checkout. */
    url: string | null
}

export interface PaymentsStatusDto {
    gateway: PaymentGatewayId | null
    modo: "teste" | "producao"
    disponivel: boolean
    chaveConfigurada: boolean
    chaveNoModoCerto: boolean
    webhook: { registrado: boolean; url: string | null; registradoEm: string | null; anteriorPendente: boolean }
    urlEsperada: string
    urlPublica: boolean
    recusas: { total: number; ultimaEm: string | null }
    permissoes: readonly string[]
}

export interface BillingEventDto {
    id: string
    eventId: string
    evento: string
    tipo: string
    modo: string
    resultado: "processado" | "ignorado" | "falha" | "processando"
    motivo: string | null
    empresa: { id: string; nome: string | null } | null
    recebidoEm: string
    tentativas: number
}

export interface PlanProductStatusDto {
    planoId: string
    planoNome: string
    slots: Array<{
        slot: "mensal" | "anual" | "vaga"
        precoPlanoCentavos: number
        ref: {
            productId: string | null
            versao: number
            estado: "sincronizado" | "pendente" | "falha"
            motivo: string | null
            precoCentavos: number
        } | null
        /** Preço do produto no gateway (`null` sem leitura ou sem produto). */
        precoGatewayCentavos: number | null
    }>
}

export interface PlanProductsDto {
    disponivel: boolean
    modo: "teste" | "producao" | null
    leituraGatewayFalhou: boolean
    planos: PlanProductStatusDto[]
}

/** Estado público da assinatura (landing): sem dados de empresa. */
export interface PublicSubscribeStateDto {
    disponivel: boolean
    textoBotao: string
}
