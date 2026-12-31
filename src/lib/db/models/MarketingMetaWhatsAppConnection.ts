import mongoose, { Schema, type Model, type Types } from "mongoose"
import type { EncryptedSecret } from "@/lib/crypto/secretBox"
import {
    ATTENTION_CODES,
    CHECK_KEYS,
    CHECK_RESULTS,
    CONNECTION_MODES,
    META_EVENTS,
    type AttentionCode,
    type CheckKey,
    type CheckResult,
    type ConnectionMode,
    type MetaEvent,
} from "@/features/marketing/conversions/destinations/meta-whatsapp/constants"

/**
 * Vínculo da empresa com a Meta Ads para anúncios que abrem conversa no WhatsApp
 * (`marketing_meta_whatsapp_connections`, ZC-100). A credencial é própria, separada da do atendimento, cifrada e nunca
 * sai do servidor. Nasce em simulação; só a ativação explícita passa a transmitir, e só fatos posteriores a ela.
 */
export interface IMetaEventMapping {
    eventoMeta: MetaEvent
    definitionId: Types.ObjectId
    /** Vigência `[desde, ate)`: o fato usa o mapeamento do instante dele. */
    desde: Date
    ate: Date | null
}

export interface IMetaVerification {
    em: Date
    itens: Array<{ chave: CheckKey; resultado: CheckResult }>
    aprovada: boolean
}

export interface IMarketingMetaWhatsAppConnection {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    nome: string
    whatsappNumberId: Types.ObjectId
    /** Conta do WhatsApp do número quando o vínculo foi salvo. */
    wabaId: string
    contaAnuncios: string
    datasetId: string
    credencial: EncryptedSecret
    credencialEm: Date
    modo: ConnectionMode
    ativadaEm: Date | null
    atencao: { codigo: AttentionCode; em: Date } | null
    verificacao: IMetaVerification | null
    ultimoTeste: { em: Date; resultado: "recebido" | "recusado" | "sem_confirmacao" } | null
    mapeamentos: IMetaEventMapping[]
    /** Última intenção de envio: põe o envio em disputa com a pausa e a edição na transação. */
    usadaEm: Date | null
    /** Confirmação de ativar pedida na tela e ainda não usada: só o resumo dela. */
    confirmacaoAtivacao: { hash: string; revisao: number; expiraEm: Date } | null
    revisao: number
    createdBy: string
    updatedBy: string
    createdAt: Date
    updatedAt: Date
}

const connectionSchema = new Schema<IMarketingMetaWhatsAppConnection>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        nome: { type: String, required: true },
        whatsappNumberId: { type: Schema.Types.ObjectId, ref: "WhatsAppNumber", required: true },
        wabaId: { type: String, required: true },
        contaAnuncios: { type: String, required: true },
        datasetId: { type: String, required: true },
        credencial: { type: Schema.Types.Mixed, required: true },
        credencialEm: { type: Date, required: true },
        modo: { type: String, enum: CONNECTION_MODES, required: true },
        ativadaEm: { type: Date, default: null },
        atencao: { type: new Schema({ codigo: { type: String, enum: ATTENTION_CODES, required: true }, em: { type: Date, required: true } }, { _id: false }), default: null },
        verificacao: {
            type: new Schema(
                {
                    em: { type: Date, required: true },
                    itens: { type: [new Schema({ chave: { type: String, enum: CHECK_KEYS, required: true }, resultado: { type: String, enum: CHECK_RESULTS, required: true } }, { _id: false })], required: true },
                    aprovada: { type: Boolean, required: true },
                },
                { _id: false },
            ),
            default: null,
        },
        ultimoTeste: { type: new Schema({ em: { type: Date, required: true }, resultado: { type: String, enum: ["recebido", "recusado", "sem_confirmacao"], required: true } }, { _id: false }), default: null },
        mapeamentos: {
            type: [
                new Schema<IMetaEventMapping>(
                    {
                        eventoMeta: { type: String, enum: META_EVENTS, required: true },
                        definitionId: { type: Schema.Types.ObjectId, ref: "MarketingEventDefinition", required: true },
                        desde: { type: Date, required: true },
                        ate: { type: Date, default: null },
                    },
                    { _id: false },
                ),
            ],
            default: [],
        },
        usadaEm: { type: Date, default: null },
        confirmacaoAtivacao: {
            type: new Schema({ hash: { type: String, required: true }, revisao: { type: Number, required: true }, expiraEm: { type: Date, required: true } }, { _id: false }),
            default: null,
        },
        revisao: { type: Number, required: true },
        createdBy: { type: String, required: true },
        updatedBy: { type: String, required: true },
        createdAt: { type: Date, required: true },
        updatedAt: { type: Date, required: true },
    },
    { collection: "marketing_meta_whatsapp_connections" },
)
connectionSchema.index({ companyId: 1, whatsappNumberId: 1, datasetId: 1, contaAnuncios: 1 }, { unique: true })
// Um só destino transmite por número: dois anunciantes para o mesmo clique seriam uma ambiguidade.
connectionSchema.index({ companyId: 1, whatsappNumberId: 1 }, { unique: true, partialFilterExpression: { modo: "transmissao" } })

export const MarketingMetaWhatsAppConnection: Model<IMarketingMetaWhatsAppConnection> =
    (mongoose.models.MarketingMetaWhatsAppConnection as Model<IMarketingMetaWhatsAppConnection>) ||
    mongoose.model<IMarketingMetaWhatsAppConnection>("MarketingMetaWhatsAppConnection", connectionSchema)
