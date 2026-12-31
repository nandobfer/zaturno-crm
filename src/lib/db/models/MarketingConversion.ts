import mongoose, { Schema, type Model, type Types } from "mongoose"
import { CONVERSION_FACTS, DELIVERY_STATUSES, IMPEDIMENTS, type ConversionFact, type DeliveryStatus, type Impediment } from "@/features/marketing/conversions/constants"
import { CONSENT_PURPOSES, type ConsentPurpose } from "@/features/marketing/constants"

/**
 * Ocorrência comercial (`marketing_conversions`, ZC-95): um marco de uma oportunidade, único por `identidade`. O `_id`
 * não muda com nome, regra, destino, tentativa ou mescla. Correções ficam em `marketing_conversion_revisions`. Sem texto
 * livre do CRM, telefone, e-mail ou identificador de clique.
 */
export interface IConversionEventRef {
    definitionId: Types.ObjectId
    versao: number
    nome: string
}

/** Autorização usada na avaliação: a ocorrência deixa de valer quando ela termina. */
export interface IConversionAuthorization {
    finalidade: ConsentPurpose
    consentId: Types.ObjectId
    manifestadaEm: Date
    validaAte: Date
    politicaVersao: number
}

export interface IMarketingConversion {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    identidade: string
    acontecimento: ConversionFact
    referencia: string | null
    leadId: Types.ObjectId
    /** Leads absorvidos por mescla de onde esta ocorrência veio. */
    leadsOriginais: Types.ObjectId[]
    /** Só com a atribuição autorizada. */
    contactId: Types.ObjectId | null
    interacaoId: Types.ObjectId | null
    autorizacoes: IConversionAuthorization[]
    appointmentId: Types.ObjectId | null
    /** Envio de formulário que é o próprio fato (`submissao_site`, ZC-99). */
    submissaoId: Types.ObjectId | null
    quoteId: Types.ObjectId | null
    eventos: IConversionEventRef[]
    /** Caminho do fato no CRM (`LeadEvent.caminho` ou `agenda`). */
    caminho: string
    ocorridaEm: Date
    previstaPara: Date | null
    registradaEm: Date
    valor: number | null
    moeda: string | null
    /** `false` = cancelada, reaberta ou consolidada em outra. */
    vigente: boolean
    consolidadaEm: Types.ObjectId | null
    revisao: number
    situacao: DeliveryStatus
    impedimentos: Impediment[]
    /** Última comprovação do canal (ZC-100). */
    comprovadaEm: Date | null
    /** Primeira avaliação local concluída: uma reavaliação não conta o fato de novo na telemetria (ZC-99). */
    avaliacaoContadaEm: Date | null
    /** Primeira conclusão de uma transmissão à Meta: a telemetria conta cada resultado uma vez (ZC-100). */
    marcosFormulario?: string[]
    metaContadaEm: Date | null
    /** Primeiro aceite pela Meta: contado à parte, porque pode vir depois de um bloqueio (ZC-100). */
    metaAceitaEm: Date | null
    /** Os mesmos marcos na Meta Ads (ZC-99), contados à parte. */
    metaWebContadaEm: Date | null
    metaWebAceitaEm: Date | null
    /** Destinos do Google Ads com o primeiro resultado já contado: revisão e repetição não contam outra venda (ZC-98). */
    googleContadas: string[]
    /** Destinos do Google Ads que já processaram este marco (ZC-98). */
    googleProcessadas: string[]
    politicaVersao: number
    venceEm: Date
}

export const conversionEventRefSchema = new Schema<IConversionEventRef>(
    { definitionId: { type: Schema.Types.ObjectId, ref: "MarketingEventDefinition", required: true }, versao: { type: Number, required: true }, nome: { type: String, required: true } },
    { _id: false },
)

const conversionSchema = new Schema<IMarketingConversion>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        identidade: { type: String, required: true },
        acontecimento: { type: String, enum: CONVERSION_FACTS, required: true },
        referencia: { type: String, default: null },
        leadId: { type: Schema.Types.ObjectId, ref: "Lead", required: true },
        leadsOriginais: { type: [{ type: Schema.Types.ObjectId, ref: "Lead" }], default: [] },
        contactId: { type: Schema.Types.ObjectId, ref: "Contact", default: null },
        interacaoId: { type: Schema.Types.ObjectId, ref: "MarketingInteraction", default: null },
        autorizacoes: {
            type: [
                new Schema<IConversionAuthorization>(
                    {
                        finalidade: { type: String, enum: CONSENT_PURPOSES, required: true },
                        consentId: { type: Schema.Types.ObjectId, ref: "MarketingConsent", required: true },
                        manifestadaEm: { type: Date, required: true },
                        validaAte: { type: Date, required: true },
                        politicaVersao: { type: Number, required: true },
                    },
                    { _id: false },
                ),
            ],
            default: [],
        },
        appointmentId: { type: Schema.Types.ObjectId, ref: "Appointment", default: null },
        submissaoId: { type: Schema.Types.ObjectId, ref: "MarketingSubmission", default: null },
        quoteId: { type: Schema.Types.ObjectId, ref: "Quote", default: null },
        eventos: { type: [conversionEventRefSchema], required: true },
        caminho: { type: String, required: true },
        ocorridaEm: { type: Date, required: true },
        previstaPara: { type: Date, default: null },
        registradaEm: { type: Date, required: true },
        valor: { type: Number, default: null },
        moeda: { type: String, default: null },
        vigente: { type: Boolean, required: true },
        consolidadaEm: { type: Schema.Types.ObjectId, ref: "MarketingConversion", default: null },
        revisao: { type: Number, required: true },
        situacao: { type: String, enum: DELIVERY_STATUSES, required: true },
        impedimentos: { type: [{ type: String, enum: IMPEDIMENTS }], default: [] },
        comprovadaEm: { type: Date, default: null },
        marcosFormulario: { type: [String], default: undefined },
        avaliacaoContadaEm: { type: Date, default: null },
        metaContadaEm: { type: Date, default: null },
        metaAceitaEm: { type: Date, default: null },
        metaWebContadaEm: { type: Date, default: null },
        metaWebAceitaEm: { type: Date, default: null },
        googleContadas: { type: [String], default: [] },
        googleProcessadas: { type: [String], default: [] },
        politicaVersao: { type: Number, required: true },
        venceEm: { type: Date, required: true },
    },
    { collection: "marketing_conversions" },
)
conversionSchema.index({ companyId: 1, identidade: 1 }, { unique: true })
conversionSchema.index({ companyId: 1, leadId: 1, ocorridaEm: -1 })
conversionSchema.index({ companyId: 1, contactId: 1 })
conversionSchema.index({ companyId: 1, "autorizacoes.consentId": 1 })
conversionSchema.index({ venceEm: 1 })

export const MarketingConversion: Model<IMarketingConversion> =
    (mongoose.models.MarketingConversion as Model<IMarketingConversion>) || mongoose.model<IMarketingConversion>("MarketingConversion", conversionSchema)
