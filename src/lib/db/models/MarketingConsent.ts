import mongoose, { Schema, type Model, type Types } from "mongoose"
import { CONSENT_PURPOSES, CONSENT_SOURCES, STORED_CONSENT_STATES, type ConsentPurpose, type ConsentSource, type StoredConsentState } from "@/features/marketing/constants"

/**
 * Manifestações do contato sobre o uso publicitário dos dados (`marketing_consents`, ZC-93), por finalidade. Cada
 * manifestação é um registro; vale a mais recente (`currentConsent`). `encerramento` abre a retenção do comprovante.
 */
export interface IMarketingConsent {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    contactId: Types.ObjectId
    finalidade: ConsentPurpose
    estado: StoredConsentState
    fonte: ConsentSource
    textoVersao: number
    /** Onde está a prova da manifestação (ex.: "conversa de 12/05, 14h"). */
    evidenciaRef: string
    manifestadaEm: Date
    registradaEm: Date
    registradaPor: string
    politicaVersao: number
    /** Só nas autorizações. */
    validaAte: Date | null
    encerramento: { em: Date; por: string | null; politicaVersao: number; venceEm: Date } | null
    herdada: boolean
    conflitoEm: Date | null
    /**
     * Manifestação feita num formulário do site (ZC-94): vale só para a origem deste envio e nunca muda a situação geral
     * do contato, porque o número foi digitado por quem preencheu.
     */
    submissaoId?: Types.ObjectId | null
    /** Manifestação feita no site e trazida por uma referência do WhatsApp (ZC-97): vale só para aquela origem. */
    referenciaId?: Types.ObjectId | null
    manifestacaoId?: string | null
    /** Todas as manifestações que cobrem a origem, quando ela atravessou endereços do site: revogar qualquer uma encerra. */
    manifestacoes?: string[]
    /** Sobe a cada origem gravada: põe a gravação em disputa com a revogação e a eliminação na transação. */
    usos: number
}

const consentSchema = new Schema<IMarketingConsent>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        contactId: { type: Schema.Types.ObjectId, ref: "Contact", required: true },
        finalidade: { type: String, enum: CONSENT_PURPOSES, required: true },
        estado: { type: String, enum: STORED_CONSENT_STATES, required: true },
        fonte: { type: String, enum: CONSENT_SOURCES, required: true },
        textoVersao: { type: Number, required: true },
        evidenciaRef: { type: String, required: true },
        manifestadaEm: { type: Date, required: true },
        registradaEm: { type: Date, required: true },
        registradaPor: { type: String, required: true },
        politicaVersao: { type: Number, required: true },
        validaAte: { type: Date, default: null },
        encerramento: {
            type: new Schema({ em: { type: Date, required: true }, por: { type: String, default: null }, politicaVersao: { type: Number, required: true }, venceEm: { type: Date, required: true } }, { _id: false }),
            default: null,
        },
        herdada: { type: Boolean, default: false },
        conflitoEm: { type: Date, default: null },
        submissaoId: { type: Schema.Types.ObjectId, ref: "MarketingSubmission" },
        referenciaId: { type: Schema.Types.ObjectId, ref: "MarketingWhatsAppReference" },
        manifestacaoId: { type: String },
        manifestacoes: { type: [String], default: undefined },
        usos: { type: Number, default: 0 },
    },
    { collection: "marketing_consents" },
)
consentSchema.index({ companyId: 1, contactId: 1, finalidade: 1, manifestadaEm: -1 })
consentSchema.index({ companyId: 1, submissaoId: 1, finalidade: 1 }, { unique: true, partialFilterExpression: { submissaoId: { $type: "objectId" } } })
consentSchema.index({ companyId: 1, manifestacaoId: 1 }, { partialFilterExpression: { manifestacaoId: { $type: "string" } } })
consentSchema.index({ companyId: 1, referenciaId: 1, finalidade: 1 }, { unique: true, partialFilterExpression: { referenciaId: { $type: "objectId" } } })
consentSchema.index({ companyId: 1, manifestacoes: 1 }, { partialFilterExpression: { manifestacoes: { $type: "string" } } })
consentSchema.index({ estado: 1, validaAte: 1 })
consentSchema.index({ "encerramento.venceEm": 1 }, { partialFilterExpression: { "encerramento.venceEm": { $type: "date" } } })

export const MarketingConsent: Model<IMarketingConsent> =
    (mongoose.models.MarketingConsent as Model<IMarketingConsent>) || mongoose.model<IMarketingConsent>("MarketingConsent", consentSchema)
