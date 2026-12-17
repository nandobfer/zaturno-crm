import mongoose, { Schema, type Model, type Types } from "mongoose"
import { auditPlugin } from "../plugins/audit.plugin"

/**
 * Campanha — `campaigns`. O CRM cria, submete, aprova e dispara (motor em
 * `features/campaigns/dispatch`); `disparo` guarda o que foi enviado, o plano e o estado do motor.
 */

import { CAMPAIGN_APPROVAL_ACTIONS, CAMPAIGN_OFFER_MODES, CAMPAIGN_STATUSES, type CampaignApprovalAction, type CampaignOfferMode, type CampaignStatus } from "@/features/campaigns/constants"

export { CAMPAIGN_STATUSES, type CampaignStatus, type CampaignApprovalAction }

export interface ICampaignSegment {
    filiais: Types.ObjectId[] | "todas"
    filtros: {
        cidades?: string[]
        ufs?: string[]
        etapas?: string[]
        interesseMin?: number | null
        campanhasAnteriores?: Types.ObjectId[]
        /** Situação de compra do cadastro de clientes (regra da filial ou da empresa). */
        situacaoCompra?: string[]
        /** Frequência média de compra no período de análise (12 ou 24 meses). */
        frequencia?: { periodoMeses: number; faixas: string[] } | null
        /** Filtro "Compra de produtos" (issue #125): regras E; ids de produto como texto. */
        compraProdutos?: Array<{ tipo: string; produtos: { atalho: "campanha" } | { productIds: string[] }; periodoMeses: number; quantidadeMinima?: number | null }>
        /** Agente Classificador: classes, situações de recompra e indicados (motivos); só valem com ele ligado. */
        classificador?: { classes?: string[]; recompra?: string[]; indicados?: { motivos: string[] } | null } | null
        /** Comprou o produto nos últimos N meses (compras guardadas pela conversão). */
        produtosComprados?: { productIds: Types.ObjectId[] | string[]; meses: number } | null
        /** Período de compra (#197): datas `yyyy-MM-dd` e o atalho só como rótulo. */
        periodoCompra?: { modo: string; de?: string | null; ate?: string | null; atalho?: string | null } | null
        /** Faturamento dos últimos 12 meses em R$ (#197). */
        faturamento12m?: { de: number | null; ate: number | null } | null
        /** Vendedores (ids como texto; nenhum = todos) e Bolsão (#197). */
        carteira?: { vendedores: string[]; incluirBolsao: boolean } | null
        /** Cotação não fechada: recortes; período por atalho fica relativo até a aprovação. */
        cotacaoNaoFechada?: {
            periodo?: { atalho?: string | null; de?: string | null; ate?: string | null } | null
            situacoes?: string[]
            motivos?: string[]
            productIds?: string[]
            valor?: { de: number | null; ate: number | null } | null
        } | null
        /** Campos de lista do cliente (ZC-87): chave do campo personalizado e opções (qualquer uma). */
        camposCliente?: Array<{ chave: string; valores: string[] }>
    }
    /** Clientes importados por planilha: com lista, o público fica restrito a ela. */
    lista?: { clientIds: Types.ObjectId[]; arquivo: string; importadaEm: Date } | null
    /** Clientes tirados à mão do público (#197). */
    excluidos?: Types.ObjectId[]
    /** Público pronto aplicado (só rótulo do selo). */
    publicoPronto?: { id: string; nome: string } | null
}

/** Meta da campanha: cópia do tipo (nome, tipo do valor, métrica) no momento em que foi escolhida. */
export interface ICampaignGoal {
    goalTypeId: Types.ObjectId
    nome: string
    tipoValor: "percentual" | "moeda" | "numero"
    metrica: "financeira" | "conversao" | "acionamento" | null
    valor: number
    /** Realizado informado à mão (só metas personalizadas, sem métrica automática). */
    realizado?: number | null
    realizadoEm?: Date | null
    realizadoPor?: Types.ObjectId | null
}

export interface ICampaignDispatch {
    templateEnviado: string | null
    textoEnviado: string | null
    iniciadoEm: Date | null
    concluidoEm: Date | null
    /** Cópia do plano de envio (dias da agenda) gravada na publicação: base do ritmo da meta de acionamento. */
    planoEnvio?: ICampaignSendPlan | null
    /** Pausa: `motivo` = código (`REQUESTED` = pedida no CRM; os demais, automáticos do motor). */
    pausa?: { motivo: string; mensagem: string | null; desde: Date } | null
    /** O motor está segurando o ritmo (cota de 24 h, vazão da Meta, Meta fora). */
    limitacao?: { motivo: string; desde: Date } | null
    /** Aviso do número de envio sem pausar (ex.: qualidade amarela). */
    aviso?: { motivo: string; mensagem: string | null; em: Date } | null
    /** Destinatários cancelados ao concluir antecipadamente ou abortar. */
    cancelados?: number | null
    /** Motor de disparo: posse da campanha numa instância (lease) e cursor do ritmo (leaky bucket). */
    lease?: { owner: string; ate: Date } | null
    cursorEnvio?: Date | null
    /** Por que terminou sem enviar tudo (ex.: número removido). */
    motivoConclusao?: string | null
    atualizadoEm?: Date | null
}

export interface ICampaignSendPlan {
    total: number
    dias: Array<{ data: string; envios: number; inicio: string; fim: string }>
}

/** Linha "O que mudou" de uma alteração (#293), já com os nomes do momento: "Data fim: 30/11/2026 → 15/12/2026". */
export interface ICampaignChangeLine {
    campo: string
    antes: string
    depois: string
}

/**
 * Alteração de campanha em andamento aguardando aprovação (#293). `campos` são os campos liberados no
 * formato do formulário (`campaignChangeSchema`); a campanha segue com a versão aprovada até alguém aprovar.
 */
export interface ICampaignPendingChange {
    campos: Record<string, unknown>
    enviadaPor: Types.ObjectId
    enviadaEm: Date
}

export interface ICampaign {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    codigo: string
    nome: string
    objetivo: string
    /** Regras da campanha (prazos, limites, pagamento, brindes...), texto livre. */
    regras?: string
    status: CampaignStatus
    segmento: ICampaignSegment
    offerId: Types.ObjectId | null
    /** O que a campanha divulga; sem `modo` (campanha antiga) vale "oferta" com `offerId` e "nenhuma" sem. */
    oferta?: { modo: CampaignOfferMode; productIds: Types.ObjectId[] } | null
    metas?: ICampaignGoal[]
    /** Período em que a campanha vale (dias `yyyy-MM-dd` de Brasília); o encerramento é pela data fim. */
    periodo?: { inicio: string | null; fim: string | null } | null
    /**
     * Número de WhatsApp de envio (ZC-37), escolhido na etapa WhatsApp e fixo a partir da aprovação. `null` =
     * rascunho sem número ou campanha gravada antes dos vários números sem número na empresa.
     */
    whatsappNumberId?: Types.ObjectId | null
    /** Template aprovado do número de envio + origens das variáveis + arquivo do cabeçalho. */
    template: {
        templateId: string
        nome: string
        idioma: string
        categoria: "MARKETING" | "UTILITY"
        variaveis: Record<string, { tipo: string; campo?: string; valor?: string; seVazio?: string }>
        midiaCabecalho: { storageKey: string; fileName: string; mimeType: string } | null
    } | null
    agenda: { inicio: Date | null; janela: { de: string; ate: string }; porMinuto: number }
    /** `reservaHoras` (issue #245): ausente nas campanhas antigas = 24. */
    /** `agente` (ZC-90): o Agente Atendente responde primeiro; sem responsável nem reserva no envio. */
    alocacao: { modo: "filial" | "manual" | "agente"; vendedores: Types.ObjectId[]; reservaHoras?: number | null }
    publicoEstimado: {
        contatos: number
        clientes: number
        exclusoes: { foraFiliais: number; foraLista?: number; foraFiltros: number; semWhatsapp: number; optOut: number; tiradosMao?: number }
    }
    /** `diff`: o que mudou, só nos itens de alteração aprovada ou autoaprovada (#293). */
    aprovacao: Array<{ acao: CampaignApprovalAction; userId: Types.ObjectId | null; observacao?: string | null; em: Date; diff?: ICampaignChangeLine[] | null }>
    /** Uma alteração por vez (#293); `null` sem alteração pendente. */
    alteracaoPendente?: ICampaignPendingChange | null
    submetidaPor: Types.ObjectId | null
    /** Escopo do público de quem submeteu (#197): a aprovação congela o público com ele. */
    escopoPublico?: { filiais?: string[] | null; vendedores?: Array<string | null> | null } | null
    disparo: ICampaignDispatch
    metricas: { envios: number; respostas: number; cotacoes: number; convertido: number }
    createdAt?: Date
    updatedAt?: Date
    createdBy?: string
}

const campaignSchema = new Schema<ICampaign>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        codigo: { type: String, required: true },
        nome: { type: String, required: true, trim: true, maxlength: 120 },
        objetivo: { type: String, trim: true, default: "", maxlength: 500 },
        regras: { type: String, trim: true, default: "", maxlength: 2000 },
        status: { type: String, enum: CAMPAIGN_STATUSES, default: "rascunho" },
        segmento: {
            filiais: { type: Schema.Types.Mixed, default: "todas" },
            filtros: {
                cidades: { type: [String], default: undefined },
                ufs: { type: [String], default: undefined },
                etapas: { type: [String], default: undefined },
                interesseMin: { type: Number, default: null },
                campanhasAnteriores: { type: [Schema.Types.ObjectId], default: undefined },
                situacaoCompra: { type: [String], default: undefined },
                frequencia: { type: Schema.Types.Mixed, default: null },
                compraProdutos: { type: Schema.Types.Mixed, default: undefined },
                classificador: { type: Schema.Types.Mixed, default: null },
                produtosComprados: { type: Schema.Types.Mixed, default: null },
                periodoCompra: { type: Schema.Types.Mixed, default: null },
                faturamento12m: { type: Schema.Types.Mixed, default: null },
                carteira: { type: Schema.Types.Mixed, default: null },
                // Filtro ligado sem recortes é um objeto vazio, que o `minimize` do Mongoose apagaria: guarda `{ periodo: null }`.
                cotacaoNaoFechada: { type: Schema.Types.Mixed, default: null, set: (value: unknown) => (value && typeof value === "object" && !Object.keys(value).length ? { periodo: null } : value) },
                camposCliente: { type: Schema.Types.Mixed, default: undefined },
            },
            lista: { type: Schema.Types.Mixed, default: null },
            excluidos: { type: [Schema.Types.ObjectId], default: undefined },
            publicoPronto: { type: Schema.Types.Mixed, default: null },
        },
        offerId: { type: Schema.Types.ObjectId, ref: "Offer", default: null },
        oferta: {
            modo: { type: String, enum: CAMPAIGN_OFFER_MODES },
            productIds: { type: [Schema.Types.ObjectId], default: undefined },
        },
        metas: {
            type: [
                new Schema(
                    {
                        goalTypeId: { type: Schema.Types.ObjectId, ref: "GoalType", required: true },
                        nome: { type: String, required: true },
                        tipoValor: { type: String, enum: ["percentual", "moeda", "numero"], required: true },
                        metrica: { type: String, enum: ["financeira", "conversao", "acionamento", null], default: null },
                        valor: { type: Number, required: true },
                        realizado: { type: Number, default: null },
                        realizadoEm: { type: Date, default: null },
                        realizadoPor: { type: Schema.Types.ObjectId, ref: "User", default: null },
                    },
                    { _id: false },
                ),
            ],
            default: [],
        },
        periodo: {
            inicio: { type: String, default: null },
            fim: { type: String, default: null },
        },
        whatsappNumberId: { type: Schema.Types.ObjectId, ref: "WhatsAppNumber", default: null },
        template: { type: Schema.Types.Mixed, default: null },
        agenda: {
            inicio: { type: Date, default: null },
            janela: { de: { type: String, default: "08:30" }, ate: { type: String, default: "17:30" } },
            porMinuto: { type: Number, min: 2, max: 20, default: 8 },
        },
        alocacao: {
            modo: { type: String, enum: ["filial", "manual", "agente"], default: "filial" },
            vendedores: { type: [Schema.Types.ObjectId], default: [] },
            reservaHoras: { type: Number, min: 1, max: 72, default: null },
        },
        publicoEstimado: {
            contatos: { type: Number, default: 0 },
            clientes: { type: Number, default: 0 },
            exclusoes: {
                foraFiliais: { type: Number, default: 0 },
                foraLista: { type: Number, default: 0 },
                foraFiltros: { type: Number, default: 0 },
                semWhatsapp: { type: Number, default: 0 },
                optOut: { type: Number, default: 0 },
                tiradosMao: { type: Number, default: 0 },
            },
        },
        escopoPublico: {
            type: new Schema({ filiais: { type: [String], default: undefined }, vendedores: { type: [String], default: undefined } }, { _id: false }),
            default: null,
        },
        aprovacao: {
            type: [
                new Schema(
                    {
                        acao: { type: String, enum: CAMPAIGN_APPROVAL_ACTIONS, required: true },
                        // Sem usuário só no descarte automático da alteração (campanha encerrada, #293).
                        userId: { type: Schema.Types.ObjectId, ref: "User", default: null },
                        observacao: { type: String, default: null },
                        em: { type: Date, default: Date.now },
                        diff: { type: Schema.Types.Mixed, default: undefined },
                    },
                    { _id: false },
                ),
            ],
            default: [],
        },
        submetidaPor: { type: Schema.Types.ObjectId, ref: "User", default: null },
        alteracaoPendente: { type: Schema.Types.Mixed, default: null },
        disparo: {
            templateEnviado: { type: String, default: null },
            textoEnviado: { type: String, default: null },
            iniciadoEm: { type: Date, default: null },
            concluidoEm: { type: Date, default: null },
            planoEnvio: { type: Schema.Types.Mixed, default: null },
            pausa: { type: Schema.Types.Mixed, default: null },
            limitacao: { type: Schema.Types.Mixed, default: null },
            aviso: { type: Schema.Types.Mixed, default: null },
            cancelados: { type: Number, default: null },
            lease: { type: Schema.Types.Mixed, default: null },
            cursorEnvio: { type: Date, default: null },
            motivoConclusao: { type: String, default: null },
            atualizadoEm: { type: Date, default: null },
        },
        metricas: {
            envios: { type: Number, default: 0 },
            respostas: { type: Number, default: 0 },
            cotacoes: { type: Number, default: 0 },
            convertido: { type: Number, default: 0 },
        },
    },
    { collection: "campaigns" },
)

campaignSchema.plugin(auditPlugin)
campaignSchema.index({ companyId: 1, codigo: 1 }, { unique: true })
campaignSchema.index({ companyId: 1, status: 1, createdAt: -1 })
campaignSchema.index({ companyId: 1, status: 1, "periodo.fim": 1 })
campaignSchema.index({ companyId: 1, offerId: 1 })
campaignSchema.index({ companyId: 1, whatsappNumberId: 1, status: 1 })
campaignSchema.index({ status: 1, "agenda.inicio": 1 })

export const Campaign: Model<ICampaign> =
    (mongoose.models.Campaign as Model<ICampaign>) || mongoose.model<ICampaign>("Campaign", campaignSchema)
