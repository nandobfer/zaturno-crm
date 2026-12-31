import mongoose, { Schema, type Model, type Types } from "mongoose"
import type { EncryptedSecret } from "@/lib/crypto/secretBox"
import { RECEIPT_STATES, type ReceiptState } from "@/features/marketing/meta-lead-ads/constants"

/** Resposta que ainda não está na ficha: a pergunta é a identidade; o destino acompanha o mapeamento atual. */
export interface IMetaPendingField {
    pergunta: string
    destino: string
}

/**
 * Submissão recebida da Meta (`marketing_meta_receipts`, ZC-96), uma por empresa, página, formulário e `leadgen_id`
 * (`chave`, protegida). É também a fila: `proximaEm` preenchida = há trabalho a fazer. O id original fica cifrado e as
 * respostas nunca são guardadas: a retomada consulta a Meta de novo.
 */
export interface IMarketingMetaReceipt {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    chave: string
    pageId: string
    formId: string
    /** Apagado ao concluir sem autorização publicitária, ao expirar ou ao cancelar. */
    leadgenId: EncryptedSecret | null
    testeExterno?: boolean
    testesMeta?: Array<{ chave: string; token: string; estado: "reservado" | "aceito" | "incerto" }>
    submetidaEm: Date
    recebidaEm: Date
    estado: ReceiptState
    /** Categoria fixa do problema e os campos envolvidos; nunca a resposta da pessoa. */
    motivo: string | null
    camposPendentes: string[]
    /** Só com a oportunidade criada: o que falta gravar na ficha (`camposPendentes` traz os rótulos). */
    fichaPendente: IMetaPendingField[]
    tentativas: number
    /** Não pegar antes disto; durante o processamento, é quando a reserva vence. `null` = fora da fila. */
    proximaEm: Date | null
    /** Quem está processando: concluir exige o mesmo token. */
    token: string | null
    consultadaEm: Date | null
    resolvidaEm: Date | null
    leadId: Types.ObjectId | null
    contactId: Types.ObjectId | null
    clientId: Types.ObjectId | null
    /** A submissão criou a oportunidade (`false` = reaproveitou). */
    criado: boolean
    configuracaoVersao: number | null
    /** Oportunidade já resolvida, com a origem publicitária ainda por associar. */
    origemPendente: boolean
    /** Contato vinculado a um cliente por este recebimento, com a carteira e os avisos ainda por concluir. */
    vinculoContatoId: Types.ObjectId | null
    /** `proximaEm` é só do vínculo: a ficha espera correção, e a Meta só é consultada de novo se alguém pedir a recuperação. */
    soVinculo: boolean
    /** Fim do prazo de recuperação constituído no recebimento e a política em que nasceu (`utils/retention.ts`). */
    expiraEm: Date
    politicaVersao: number
    /** Quando o controle de repetição é apagado. */
    apagarEm: Date
}

const receiptSchema = new Schema<IMarketingMetaReceipt>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        chave: { type: String, required: true },
        pageId: { type: String, required: true },
        formId: { type: String, required: true },
        leadgenId: { type: Schema.Types.Mixed, default: null },
        testeExterno: Boolean,
        testesMeta: { type: [new Schema({ chave: String, token: String, estado: String }, { _id: false })], default: undefined },
        submetidaEm: { type: Date, required: true },
        recebidaEm: { type: Date, required: true },
        estado: { type: String, enum: RECEIPT_STATES, required: true },
        motivo: { type: String, default: null },
        camposPendentes: { type: [String], default: [] },
        fichaPendente: { type: [new Schema<IMetaPendingField>({ pergunta: { type: String, required: true }, destino: { type: String, required: true } }, { _id: false })], default: [] },
        tentativas: { type: Number, default: 0 },
        proximaEm: { type: Date, default: null },
        token: { type: String, default: null },
        consultadaEm: { type: Date, default: null },
        resolvidaEm: { type: Date, default: null },
        leadId: { type: Schema.Types.ObjectId, ref: "Lead", default: null },
        contactId: { type: Schema.Types.ObjectId, ref: "Contact", default: null },
        clientId: { type: Schema.Types.ObjectId, ref: "Client", default: null },
        criado: { type: Boolean, default: false },
        configuracaoVersao: { type: Number, default: null },
        origemPendente: { type: Boolean, default: false },
        vinculoContatoId: { type: Schema.Types.ObjectId, ref: "Contact", default: null },
        soVinculo: { type: Boolean, default: false },
        expiraEm: { type: Date, required: true },
        politicaVersao: { type: Number, default: 0 },
        apagarEm: { type: Date, required: true },
    },
    { collection: "marketing_meta_receipts" },
)
receiptSchema.index({ companyId: 1, chave: 1 }, { unique: true })
receiptSchema.index({ companyId: 1, recebidaEm: -1 })
receiptSchema.index({ companyId: 1, formId: 1, estado: 1 })
receiptSchema.index({ companyId: 1, contactId: 1 })
receiptSchema.index({ companyId: 1, leadId: 1 })
receiptSchema.index({ proximaEm: 1 }, { partialFilterExpression: { proximaEm: { $type: "date" } } })
receiptSchema.index({ expiraEm: 1 })
receiptSchema.index({ apagarEm: 1 })

export const MarketingMetaReceipt: Model<IMarketingMetaReceipt> =
    (mongoose.models.MarketingMetaReceipt as Model<IMarketingMetaReceipt>) || mongoose.model<IMarketingMetaReceipt>("MarketingMetaReceipt", receiptSchema)
