import mongoose, { Schema, type Model, type Types } from "mongoose"
import { INTERACTION_CHANNELS, INTERACTION_KINDS, INTERACTION_SOURCES, RECORDED_ORIGIN_CLASSES, type InteractionChannel, type InteractionSource, type InteractionKind, type OriginClass } from "@/features/marketing/constants"

/**
 * Jornada publicitária (`marketing_interactions`, ZC-93): uma interação por ocorrência identificada na origem (`chave`,
 * ex.: `message:<id>`), única na empresa. Sem identificador de clique: ele fica cifrado em `marketing_evidence`.
 * Campanha, conjunto e anúncio só existem quando a origem os comprova.
 */
export interface IMarketingReference {
    /** `null` = a origem só informou o nome (UTM). */
    id: string | null
    nome: string | null
}

/** O que a visita ao site informou (ZC-94), sem identificador de clique nem URL completa. */
export interface IMarketingWebOrigin {
    siteId: Types.ObjectId
    siteNome: string
    /** Um dos dois: o envio de formulário ou a referência do WhatsApp (ZC-97). */
    submissaoId?: Types.ObjectId | null
    referenciaId?: Types.ObjectId | null
    visitaId: string
    origem: string | null
    meio: string | null
    termo: string | null
    conteudo: string | null
    pagina: string | null
}

/**
 * Conversa do WhatsApp ligada à visita pela referência da mensagem (ZC-97). Tem autorização própria: também complementa
 * uma visita que chegou antes por formulário, e sai sozinha quando a autorização dela termina.
 */
export interface IMarketingWhatsAppLink {
    referenciaId: Types.ObjectId
    messageId: Types.ObjectId
    consentId: Types.ObjectId
    validaAte: Date
    em: Date
}

export interface IMarketingInteraction {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    chave: string
    leadId: Types.ObjectId
    contactId: Types.ObjectId | null
    clientId: Types.ObjectId | null
    conversationId: Types.ObjectId | null
    whatsappNumberId: Types.ObjectId | null
    messageId: Types.ObjectId | null
    canal: InteractionChannel
    fonte: InteractionSource
    web?: IMarketingWebOrigin | null
    vinculo?: IMarketingWhatsAppLink | null
    classificacao: OriginClass
    natureza: InteractionKind
    titulo: string | null
    campanha: IMarketingReference | null
    conjunto: IMarketingReference | null
    anuncio: IMarketingReference | null
    /** Só nos formulários da Meta (ZC-96): o nosso cadastro do formulário, a página e a plataforma informada pela Meta. */
    formulario?: IMarketingReference | null
    pagina?: string | null
    plataforma?: string | null
    ocorridaEm: Date
    recebidaEm: Date
    processadaEm: Date
    politicaVersao: number
    venceEm: Date
    consentId: Types.ObjectId
    /** Retrato da autorização: a interação deixa de valer quando ela vence. */
    autorizacao: { manifestadaEm: Date; validaAte: Date; politicaVersao: number }
    /** Autorização revogada, recusada ou em conflito: não volta a aparecer. */
    bloqueadaEm: Date | null
}

const referenceSchema = new Schema<IMarketingReference>({ id: { type: String, default: null }, nome: { type: String, default: null } }, { _id: false })

const webSchema = new Schema<IMarketingWebOrigin>(
    {
        siteId: { type: Schema.Types.ObjectId, ref: "MarketingSite", required: true },
        siteNome: { type: String, required: true },
        submissaoId: {
            type: Schema.Types.ObjectId,
            ref: "MarketingSubmission",
            required: function (this: IMarketingWebOrigin) {
                return !this.referenciaId
            },
        },
        referenciaId: { type: Schema.Types.ObjectId, ref: "MarketingWhatsAppReference" },
        visitaId: { type: String, required: true },
        origem: { type: String, default: null },
        meio: { type: String, default: null },
        termo: { type: String, default: null },
        conteudo: { type: String, default: null },
        pagina: { type: String, default: null },
    },
    { _id: false },
)

const linkSchema = new Schema<IMarketingWhatsAppLink>(
    {
        referenciaId: { type: Schema.Types.ObjectId, ref: "MarketingWhatsAppReference", required: true },
        messageId: { type: Schema.Types.ObjectId, ref: "Message", required: true },
        consentId: { type: Schema.Types.ObjectId, ref: "MarketingConsent", required: true },
        validaAte: { type: Date, required: true },
        em: { type: Date, required: true },
    },
    { _id: false },
)

const interactionSchema = new Schema<IMarketingInteraction>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        chave: { type: String, required: true },
        leadId: { type: Schema.Types.ObjectId, ref: "Lead", required: true },
        contactId: { type: Schema.Types.ObjectId, ref: "Contact", default: null },
        clientId: { type: Schema.Types.ObjectId, ref: "Client", default: null },
        conversationId: { type: Schema.Types.ObjectId, ref: "Conversation", default: null },
        whatsappNumberId: { type: Schema.Types.ObjectId, default: null },
        messageId: { type: Schema.Types.ObjectId, ref: "Message", default: null },
        canal: { type: String, enum: INTERACTION_CHANNELS, required: true },
        fonte: { type: String, enum: INTERACTION_SOURCES, required: true },
        web: { type: webSchema },
        vinculo: { type: linkSchema },
        classificacao: { type: String, enum: RECORDED_ORIGIN_CLASSES, required: true },
        natureza: { type: String, enum: INTERACTION_KINDS, required: true },
        titulo: { type: String, default: null },
        campanha: { type: referenceSchema, default: null },
        conjunto: { type: referenceSchema, default: null },
        anuncio: { type: referenceSchema, default: null },
        formulario: { type: referenceSchema, default: undefined },
        pagina: { type: String },
        plataforma: { type: String },
        ocorridaEm: { type: Date, required: true },
        recebidaEm: { type: Date, required: true },
        processadaEm: { type: Date, required: true },
        politicaVersao: { type: Number, required: true },
        venceEm: { type: Date, required: true },
        consentId: { type: Schema.Types.ObjectId, ref: "MarketingConsent", required: true },
        autorizacao: {
            type: new Schema({ manifestadaEm: { type: Date, required: true }, validaAte: { type: Date, required: true }, politicaVersao: { type: Number, required: true } }, { _id: false }),
            required: true,
        },
        bloqueadaEm: { type: Date, default: null },
    },
    { collection: "marketing_interactions" },
)
interactionSchema.index({ companyId: 1, chave: 1 }, { unique: true })
interactionSchema.index({ companyId: 1, leadId: 1, ocorridaEm: -1 })
interactionSchema.index({ companyId: 1, contactId: 1 })
interactionSchema.index({ companyId: 1, consentId: 1 })
interactionSchema.index({ companyId: 1, classificacao: 1, natureza: 1, leadId: 1 })
interactionSchema.index({ companyId: 1, "campanha.id": 1 }, { partialFilterExpression: { "campanha.id": { $type: "string" } } })
interactionSchema.index({ companyId: 1, "formulario.id": 1 }, { partialFilterExpression: { "formulario.id": { $type: "string" } } })
interactionSchema.index({ companyId: 1, "campanha.nome": 1 }, { partialFilterExpression: { "campanha.nome": { $type: "string" } } })
interactionSchema.index({ companyId: 1, "web.visitaId": 1, leadId: 1 }, { partialFilterExpression: { "web.visitaId": { $type: "string" } } })
interactionSchema.index({ companyId: 1, "vinculo.consentId": 1 }, { partialFilterExpression: { "vinculo.consentId": { $type: "objectId" } } })
interactionSchema.index({ venceEm: 1 })

export const MarketingInteraction: Model<IMarketingInteraction> =
    (mongoose.models.MarketingInteraction as Model<IMarketingInteraction>) || mongoose.model<IMarketingInteraction>("MarketingInteraction", interactionSchema)
