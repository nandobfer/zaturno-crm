import mongoose, { Schema, type Model, type Types } from "mongoose"
import { auditPlugin } from "../plugins/audit.plugin"
import type { LeadStage } from "@/features/funnel/constants"
import { ORIGIN_CLASSES, type OriginClass } from "@/features/marketing/constants"
import { isOpenStage } from "@/features/funnel/board"

/**
 * Índices únicos de lead ativo, filtrados por `emAndamento` (ZC-29: as etapas são colunas de cada
 * empresa, então o filtro não pode listar chaves). Criados pela migração `funnel-columns`.
 */
export const ACTIVE_LEAD_PER_CLIENT_INDEX = "active_lead_per_client_v3"
export const ACTIVE_LEAD_PER_CONTACT_INDEX = "active_lead_per_contact_v2"
/** Índices antigos (filtro por `etapa: { $in: [...] }`), removidos pela migração depois de criar os novos. */
export const LEGACY_ACTIVE_LEAD_INDEXES = ["active_lead_per_client", "active_lead_per_client_v2", "active_lead_per_contact"] as const

/**
 * Lead — presença de um cliente (ou de um contato ainda sem cliente) no funil (`leads`).
 * Um lead ATIVO por cliente e, sem cliente, um por contato. Criado SOMENTE por
 * `features/funnel/services/lead-creation-service.ts` (entrada de mensagem, criação manual,
 * importação e envio de campanha — `campanhaOrigemId`). Lead sem cliente (`clientId: null`) aponta para
 * o contato não identificado em `contactId`; ao vincular, recebe o cliente e a filial dele.
 */
export interface ILead {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    clientId: Types.ObjectId | null
    /** Contato de origem; obrigatório enquanto o lead não tem cliente. */
    contactId: Types.ObjectId | null
    /** Filial do cliente; sem cliente, a filial de entrada (pode faltar). */
    filialId: Types.ObjectId | null
    /** Chave da coluna do quadro da empresa (`funnel_columns.key`). */
    etapa: LeadStage
    /** Derivado de `etapa` (`isOpenStage`), gravado pelo middleware do modelo: base do índice único. */
    emAndamento: boolean
    ordem: number
    responsavelId: Types.ObjectId | null
    campanhaOrigemId: Types.ObjectId | null
    interesse: number
    motivoPerda: string | null
    /** Última mudança de ETAPA (base de "Dias parado", do interesse e do filtro do kanban). */
    ultimaMovimentacaoEm: Date
    /** Última troca de responsável; ausente em leads antigos. */
    ultimaAtribuicaoEm?: Date | null
    respondeuEm: Date | null
    /** Lead trazido pelo Agente Garimpeiro (ZC-50): só esses mostram "Desqualificar". Ausente nos demais. */
    garimpagem?: ILeadGarimpagem | null
    /** Mensagem recebida que criou o lead (ZC-93): a retomada do recebimento reconhece a própria criação. */
    mensagemOrigemId?: Types.ObjectId | null
    /** Mensagens que criaram os leads temporários absorvidos por este (ZC-93): a retomada delas chega aqui. */
    mensagensAbsorvidas?: Types.ObjectId[]
    /** Leads removidos ao serem mesclados neste (ZC-93): quem ainda guarda o id antigo chega aqui. */
    leadsAbsorvidos?: Types.ObjectId[]
    /** Envio de formulário do site que criou o lead (ZC-94), com a mesma garantia da mensagem. */
    submissaoOrigemId?: Types.ObjectId | null
    /** Envios que criaram os leads temporários absorvidos por este (ZC-94). */
    submissoesAbsorvidas?: Types.ObjectId[]
    /** Resumo da origem publicitária (ZC-93), sem identificador de clique; a jornada fica em `marketing_interactions`. */
    origemMarketing?: ILeadMarketingOrigin | null
    /** Sobe a cada recálculo do resumo: um recálculo só grava sobre a revisão que leu. */
    origemMarketingRevisao?: number
    createdAt?: Date
    updatedAt?: Date
}

/** Uma origem do resumo. Sem `interacaoId`, só a classe é conhecida (desconhecida ou restrita). */
export interface ILeadOriginEntry {
    classificacao: OriginClass
    interacaoId: Types.ObjectId | null
    em: Date
    jornada: { marco: Date; venceEm: Date; versao: number } | null
    autorizacao: { marco: Date; venceEm: Date; versao: number } | null
}

export interface ILeadMarketingOrigin {
    aquisicao: ILeadOriginEntry | null
    primeira: ILeadOriginEntry | null
    ultima: ILeadOriginEntry | null
}

export interface ILeadDisqualification {
    motivoId: Types.ObjectId
    texto: string
    acao: "perdido" | "mover" | "manter"
    por: string
    em: Date
}

export interface ILeadGarimpagem {
    runId: Types.ObjectId
    em: Date
    desqualificacao: ILeadDisqualification | null
}

const expirySchema = new Schema({ marco: { type: Date, required: true }, venceEm: { type: Date, required: true }, versao: { type: Number, required: true } }, { _id: false })
const originEntrySchema = new Schema<ILeadOriginEntry>(
    {
        classificacao: { type: String, enum: ORIGIN_CLASSES, required: true },
        interacaoId: { type: Schema.Types.ObjectId, ref: "MarketingInteraction", default: null },
        em: { type: Date, required: true },
        jornada: { type: expirySchema, default: null },
        autorizacao: { type: expirySchema, default: null },
    },
    { _id: false },
)

const leadSchema = new Schema<ILead>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        clientId: { type: Schema.Types.ObjectId, ref: "Client", default: null },
        contactId: { type: Schema.Types.ObjectId, ref: "Contact", default: null },
        filialId: { type: Schema.Types.ObjectId, ref: "Branch", default: null },
        // Sem enum: a etapa é validada contra o quadro da empresa no serviço (`assertStage`).
        etapa: { type: String, required: true },
        emAndamento: { type: Boolean, default: true },
        ordem: { type: Number, default: 0 },
        responsavelId: { type: Schema.Types.ObjectId, ref: "User", default: null },
        campanhaOrigemId: { type: Schema.Types.ObjectId, ref: "Campaign", default: null },
        interesse: { type: Number, min: 0, max: 5, default: 0 },
        // Obrigatório quando `perdido` — garantido pela transição validada no serviço.
        motivoPerda: { type: String, default: null },
        ultimaMovimentacaoEm: { type: Date, default: Date.now },
        ultimaAtribuicaoEm: { type: Date, default: null },
        respondeuEm: { type: Date, default: null },
        garimpagem: {
            type: new Schema<ILeadGarimpagem>(
                {
                    runId: { type: Schema.Types.ObjectId, required: true },
                    em: { type: Date, required: true },
                    desqualificacao: {
                        type: new Schema<ILeadDisqualification>(
                            {
                                motivoId: { type: Schema.Types.ObjectId, required: true },
                                texto: { type: String, required: true },
                                acao: { type: String, enum: ["perdido", "mover", "manter"], required: true },
                                por: { type: String, required: true },
                                em: { type: Date, required: true },
                            },
                            { _id: false },
                        ),
                        default: null,
                    },
                },
                { _id: false },
            ),
            default: undefined,
        },
        mensagemOrigemId: { type: Schema.Types.ObjectId, ref: "Message" },
        mensagensAbsorvidas: { type: [{ type: Schema.Types.ObjectId, ref: "Message" }], default: undefined },
        leadsAbsorvidos: { type: [{ type: Schema.Types.ObjectId, ref: "Lead" }], default: undefined },
        submissaoOrigemId: { type: Schema.Types.ObjectId, ref: "MarketingSubmission" },
        submissoesAbsorvidas: { type: [{ type: Schema.Types.ObjectId, ref: "MarketingSubmission" }], default: undefined },
        origemMarketingRevisao: { type: Number },
        origemMarketing: {
            type: new Schema<ILeadMarketingOrigin>({ aquisicao: { type: originEntrySchema, default: null }, primeira: { type: originEntrySchema, default: null }, ultima: { type: originEntrySchema, default: null } }, { _id: false }),
            default: undefined,
        },
    },
    { collection: "leads" },
)

/** `emAndamento` acompanha `etapa` em toda gravação pelo modelo (save, insertMany e updates). */
leadSchema.pre("save", function () {
    if (this.isNew || this.isModified("etapa")) this.emAndamento = isOpenStage(this.etapa)
})
leadSchema.pre("insertMany", function (_next: unknown, docs: unknown) {
    for (const doc of Array.isArray(docs) ? docs : [docs]) {
        const item = doc as { etapa?: unknown; emAndamento?: boolean }
        if (typeof item?.etapa === "string") item.emAndamento = isOpenStage(item.etapa)
    }
})
leadSchema.pre(["updateOne", "updateMany", "findOneAndUpdate"], function () {
    const update = this.getUpdate() as Record<string, unknown> | null
    if (!update || Array.isArray(update)) return
    const etapa = (update.$set as Record<string, unknown> | undefined)?.etapa ?? update.etapa
    if (typeof etapa === "string") {
        this.set({ emAndamento: isOpenStage(etapa) })
        return
    }
    const onInsert = update.$setOnInsert as Record<string, unknown> | undefined
    if (typeof onInsert?.etapa === "string") update.$setOnInsert = { ...onInsert, emAndamento: isOpenStage(onInsert.etapa) }
})

leadSchema.plugin(auditPlugin)
leadSchema.index({ companyId: 1, etapa: 1, ordem: 1 })
leadSchema.index({ companyId: 1, filialId: 1, etapa: 1 })
leadSchema.index({ companyId: 1, responsavelId: 1, etapa: 1 })
// Relatório por campanha e clientes da campanha: leads criados pelo disparo.
leadSchema.index({ companyId: 1, campanhaOrigemId: 1 }, { partialFilterExpression: { campanhaOrigemId: { $type: "objectId" } } })
// Leads desqualificados do Agente Garimpeiro (Configurações › Agente Garimpeiro › Desqualificação).
leadSchema.index({ companyId: 1, "garimpagem.desqualificacao.em": -1 }, { partialFilterExpression: { "garimpagem.desqualificacao.em": { $type: "date" } } })
// Uma mensagem cria no máximo um lead (ZC-93), mesmo depois de ele ser encerrado.
leadSchema.index({ companyId: 1, mensagemOrigemId: 1 }, { unique: true, partialFilterExpression: { mensagemOrigemId: { $type: "objectId" } } })
leadSchema.index({ companyId: 1, mensagensAbsorvidas: 1 }, { partialFilterExpression: { mensagensAbsorvidas: { $type: "objectId" } } })
// Um envio de formulário cria no máximo um lead (ZC-94), mesmo depois de ele ser encerrado.
leadSchema.index({ companyId: 1, submissaoOrigemId: 1 }, { unique: true, partialFilterExpression: { submissaoOrigemId: { $type: "objectId" } } })
leadSchema.index({ companyId: 1, submissoesAbsorvidas: 1 }, { partialFilterExpression: { submissoesAbsorvidas: { $type: "objectId" } } })
leadSchema.index({ companyId: 1, leadsAbsorvidos: 1 }, { partialFilterExpression: { leadsAbsorvidos: { $type: "objectId" } } })
leadSchema.index({ companyId: 1, "origemMarketing.aquisicao.classificacao": 1 }, { partialFilterExpression: { "origemMarketing.aquisicao.classificacao": { $type: "string" } } })
leadSchema.index(
    { companyId: 1, clientId: 1 },
    {
        unique: true,
        partialFilterExpression: { emAndamento: true, clientId: { $type: "objectId" } },
        name: ACTIVE_LEAD_PER_CLIENT_INDEX,
    },
)
leadSchema.index(
    { companyId: 1, contactId: 1 },
    {
        unique: true,
        partialFilterExpression: { emAndamento: true, clientId: null, contactId: { $type: "objectId" } },
        name: ACTIVE_LEAD_PER_CONTACT_INDEX,
    },
)

export const Lead: Model<ILead> = (mongoose.models.Lead as Model<ILead>) || mongoose.model<ILead>("Lead", leadSchema)
