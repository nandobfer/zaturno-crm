import mongoose, { Schema, type Model, type Types } from "mongoose"
import { auditPlugin } from "../plugins/audit.plugin"
import { QUOTE_STATUSES, type QuoteStatus } from "@/features/funnel/constants"
import { PROPOSAL_SEND_KINDS, PROPOSAL_SEND_STATUSES, type ProposalSendKind, type ProposalSendStatus } from "@/features/proposals/constants"

/**
 * Cotação (`quotes`): qualquer produto ATIVO do catálogo. Com oferta cotável (ativa, vigente, da
 * filial da venda), entra pelo menor preço de oferta; sem oferta, pelo preço de tabela. O preço é
 * CONGELADO no momento da inclusão, pela UF da filial da venda, e vira o PISO (`pisoPreco`): o
 * vendedor pode negociar acima, nunca abaixo. Total calculado no servidor.
 * Situações: aberta → aceita (conversão com esta cotação escolhida) ou cancelada (manual, outra
 * escolhida na conversão ou volta de etapa).
 *
 * `offerId`/`offerItemId` só existem quando o item entrou por uma oferta; `productId`,
 * `precoTabela` e `ofertaNome` não existem nos itens gravados antes da cotação aberta.
 */
export interface IQuoteItem {
    _id: Types.ObjectId
    productId?: Types.ObjectId | null
    offerId?: Types.ObjectId | null
    offerItemId?: Types.ObjectId | null
    ofertaNome?: string | null
    descricao: string
    unidade: string
    quantidade: number
    /** Preço de tabela do produto na inclusão (base da economia com ofertas). */
    precoTabela?: number | null
    /** Preço de entrada congelado (oferta ou tabela): mínimo do preço negociado. Ausente em itens antigos. */
    pisoPreco?: number | null
    precoUnitario: number
    subtotal: number
    /** UF do preço congelado (`"*"` = Todas as UFs); itens antigos não têm. */
    uf?: string | null
    /**
     * Na conversão, `false` = alternativa que o cliente NÃO levou (fora do `total` da aceita).
     * `null`/ausente = aceito (cotações abertas, canceladas e aceitas antes desta marcação).
     */
    aceito?: boolean | null
}

/** Filial que vende (snapshot do nome e da UF ao gravar); cotações antigas não têm. */
export interface IQuoteSaleBranch {
    filialId: Types.ObjectId
    nome: string
    uf: string
}

/**
 * Envio direto da cotação (RN-045 a RN-051): cada remessa guarda o PDF como foi enviado, o prazo
 * opcional e a observação. A situação espelha a mensagem da conversa e só avança.
 */
export interface IQuoteSend {
    _id: Types.ObjectId
    contactId: Types.ObjectId
    contatoNome: string
    telefone: string
    conversationId: Types.ObjectId
    messageId: Types.ObjectId
    tipo: ProposalSendKind
    status: ProposalSendStatus
    em: Date
    /** Quem enviou; `null` = o Agente Vendedor (o nome dele fica em `userNome`). */
    userId: Types.ObjectId | null
    userNome: string | null
    pdf: { key: string; fileName: string; size: number; sha256: string }
    prazoDias: number | null
    validaAte: Date | null
    observacao: string
    total: number
}

export const QUOTE_CANCEL_ORIGINS = ["manual", "conversao", "volta_etapa"] as const
export type QuoteCancelOrigin = (typeof QUOTE_CANCEL_ORIGINS)[number]

export interface IQuote {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    leadId: Types.ObjectId
    clientId: Types.ObjectId
    /** "COT-000045": sequencial por empresa, independente do número das propostas (RN-047). */
    codigo?: string | null
    /** Filial que precificou a cotação (UF dos preços e ofertas). `null`/ausente em cotações antigas: vale a do cliente. */
    filialVenda: IQuoteSaleBranch | null
    itens: IQuoteItem[]
    total: number
    /** Moeda dos valores; ausente em cotações antigas (sempre reais). */
    moeda?: string
    status: QuoteStatus
    /** Última mudança dos itens (quantidade, preço, inclusão/remoção): base de "Desatualizada". */
    itensAlteradosEm?: Date | null
    /** `agente`: montada pelo Agente Vendedor (na passagem ou enviada por ele; selo "Montada pelo agente"). */
    origem?: "agente" | null
    aceitaEm?: Date | null
    canceladaEm?: Date | null
    cancelamentoOrigem?: QuoteCancelOrigin | null
    /** Quem cancelou (todas as origens; o histórico do cliente mostra no cancelamento manual). Ausente em cancelamentos antigos. */
    canceladaPor?: { userId: Types.ObjectId | null; nome: string | null } | null
    /** `volta_etapa`: a etapa para a qual o lead voltou. Ausente em cancelamentos antigos. */
    canceladaEtapa?: string | null
    envios?: IQuoteSend[]
    createdAt?: Date
    updatedAt?: Date
    createdBy?: string
}

const quoteItemSchema = new Schema<IQuoteItem>({
    productId: { type: Schema.Types.ObjectId, ref: "Product", default: null },
    offerId: { type: Schema.Types.ObjectId, ref: "Offer", default: null },
    offerItemId: { type: Schema.Types.ObjectId, default: null },
    ofertaNome: { type: String, default: null },
    descricao: { type: String, required: true },
    unidade: { type: String, default: "un" },
    quantidade: { type: Number, required: true, min: [0.0001, "Quantidade deve ser maior que zero"] },
    precoTabela: { type: Number, default: null, min: 0 },
    pisoPreco: { type: Number, default: null, min: 0 },
    precoUnitario: { type: Number, required: true, min: 0 },
    subtotal: { type: Number, required: true, min: 0 },
    uf: { type: String, default: null },
    aceito: { type: Boolean, default: null },
})

const quoteSendSchema = new Schema<IQuoteSend>({
    contactId: { type: Schema.Types.ObjectId, ref: "Contact", required: true },
    contatoNome: { type: String, required: true },
    telefone: { type: String, required: true },
    conversationId: { type: Schema.Types.ObjectId, ref: "Conversation", required: true },
    messageId: { type: Schema.Types.ObjectId, ref: "Message", required: true },
    tipo: { type: String, enum: PROPOSAL_SEND_KINDS, required: true },
    status: { type: String, enum: PROPOSAL_SEND_STATUSES, required: true },
    em: { type: Date, required: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    userNome: { type: String, default: null },
    pdf: {
        key: { type: String, required: true },
        fileName: { type: String, required: true },
        size: { type: Number, required: true },
        sha256: { type: String, required: true },
    },
    prazoDias: { type: Number, default: null },
    validaAte: { type: Date, default: null },
    observacao: { type: String, default: "" },
    total: { type: Number, required: true },
})

const quoteSaleBranchSchema = new Schema<IQuoteSaleBranch>(
    {
        filialId: { type: Schema.Types.ObjectId, ref: "Branch", required: true },
        nome: { type: String, required: true },
        uf: { type: String, required: true },
    },
    { _id: false },
)

const quoteSchema = new Schema<IQuote>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        leadId: { type: Schema.Types.ObjectId, ref: "Lead", required: true },
        clientId: { type: Schema.Types.ObjectId, ref: "Client", required: true },
        codigo: { type: String, default: null },
        filialVenda: { type: quoteSaleBranchSchema, default: null },
        itens: { type: [quoteItemSchema], default: [] },
        total: { type: Number, default: 0, min: 0 },
        moeda: { type: String, enum: ["BRL"], default: "BRL" },
        status: { type: String, enum: QUOTE_STATUSES, default: "aberta" },
        itensAlteradosEm: { type: Date, default: null },
        origem: { type: String, enum: ["agente", null], default: null },
        aceitaEm: { type: Date, default: null },
        canceladaEm: { type: Date, default: null },
        cancelamentoOrigem: { type: String, enum: [...QUOTE_CANCEL_ORIGINS, null], default: null },
        canceladaPor: {
            type: new Schema({ userId: { type: Schema.Types.ObjectId, ref: "User", default: null }, nome: { type: String, default: null } }, { _id: false }),
            default: null,
        },
        canceladaEtapa: { type: String, default: null },
        envios: { type: [quoteSendSchema], default: [] },
    },
    { collection: "quotes" },
)

quoteSchema.plugin(auditPlugin)
quoteSchema.index({ companyId: 1, leadId: 1, status: 1 })
quoteSchema.index({ companyId: 1, codigo: 1 }, { unique: true, partialFilterExpression: { codigo: { $type: "string" } } })
quoteSchema.index({ companyId: 1, "envios.messageId": 1 })
// Histórico de documentos na página do cliente.
quoteSchema.index({ companyId: 1, clientId: 1, createdAt: -1 })
// Cotações não fechadas: abertas da empresa e aceitas de cada cliente (migração `unclosed-quotes-index`).
quoteSchema.index({ companyId: 1, status: 1, clientId: 1 })

export const Quote: Model<IQuote> = (mongoose.models.Quote as Model<IQuote>) || mongoose.model<IQuote>("Quote", quoteSchema)
