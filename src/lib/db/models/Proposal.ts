import mongoose, { Schema, type Model, type Types } from "mongoose"
import { auditPlugin } from "../plugins/audit.plugin"
import {
    CATEGORY_ARTICLES,
    LEGACY_RESPONSE_STATUS,
    PROPOSAL_RESPONSE_STATUSES,
    PROPOSAL_RESULT_ORIGINS,
    PROPOSAL_SEND_KINDS,
    PROPOSAL_SEND_STATUSES,
    PROPOSAL_STATUSES,
    type CategoryArticle,
    type ProposalResponseStatus,
    type ProposalResultOrigin,
    type ProposalSendKind,
    type ProposalSendStatus,
    type ProposalStatus,
} from "@/features/proposals/constants"

/**
 * Proposta emitida (`proposals`): cópia IMUTÁVEL da cotação, do texto e das condições no momento
 * da emissão, com o PDF no storage. Número sequencial por empresa; gerar de novo a partir da
 * mesma cotação cria a versão seguinte com o mesmo número e marca a anterior como substituída.
 * `filialId` (filial do cliente) e `responsavelId` (do lead) sustentam os escopos.
 *
 * `canceladaEm`: a cotação de origem foi cancelada (manual, conversão com outra cotação ou volta
 * de etapa) e a proposta não pode mais ser enviada. `resposta`: o resultado (aprovada ou reprovada,
 * esta com motivo), registrado pelo vendedor ou pelo funil (conversão/perda do lead). `categoria`:
 * nome, título e artigo congelados na geração (título do PDF, do arquivo e concordância). Vencida e
 * Desatualizada são calculadas na leitura (validade e alteração da cotação), não gravadas.
 */
export interface IProposalItem {
    descricao: string
    unidade: string
    quantidade: number
    precoTabela: number | null
    precoUnitario: number
    subtotal: number
    ofertaNome: string | null
    /** Parcelado por unidade congelado na emissão ("2x de R$ 721,00 · 6x de R$ 255,00", #267); propostas antigas não têm. */
    condicoes?: string | null
}

export interface IProposalSend {
    _id: Types.ObjectId
    contactId: Types.ObjectId
    contatoNome: string
    telefone: string
    conversationId: Types.ObjectId
    messageId: Types.ObjectId
    tipo: ProposalSendKind
    status: ProposalSendStatus
    em: Date
    userId: Types.ObjectId
    userNome: string | null
}

export interface IProposalResponse {
    situacao: ProposalResponseStatus
    origem?: ProposalResultOrigin | null
    motivo: string | null
    em: Date | null
    userId: Types.ObjectId | null
    userNome: string | null
}

export interface IProposalCategorySnapshot {
    nome: string
    titulo: string
    artigo: CategoryArticle
}

export interface IProposal {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    leadId: Types.ObjectId
    clientId: Types.ObjectId
    quoteId: Types.ObjectId
    filialId: Types.ObjectId | null
    responsavelId: Types.ObjectId | null
    numero: string
    versao: number
    templateId: Types.ObjectId
    templateNome: string
    categoria?: IProposalCategorySnapshot | null
    texto: string
    validadeDias: number
    validaAte: Date
    pagamento: string
    itens: IProposalItem[]
    total: number
    economia: number
    /** Valores usados no texto (contato, cliente, vendedor...), como saíram no PDF. */
    variaveis: Record<string, string>
    pdf: { key: string; fileName: string; size: number; sha256: string }
    status: ProposalStatus
    substituidaEm: Date | null
    canceladaEm?: Date | null
    resposta?: IProposalResponse | null
    envios: IProposalSend[]
    criadaPorId: Types.ObjectId
    criadaPorNome: string | null
    createdBy?: string
    createdAt?: Date
    updatedAt?: Date
}

const itemSchema = new Schema<IProposalItem>(
    {
        descricao: { type: String, required: true },
        unidade: { type: String, default: "un" },
        quantidade: { type: Number, required: true },
        precoTabela: { type: Number, default: null },
        precoUnitario: { type: Number, required: true },
        subtotal: { type: Number, required: true },
        ofertaNome: { type: String, default: null },
        condicoes: { type: String, default: null },
    },
    { _id: false },
)

const sendSchema = new Schema<IProposalSend>({
    contactId: { type: Schema.Types.ObjectId, ref: "Contact", required: true },
    contatoNome: { type: String, required: true },
    telefone: { type: String, required: true },
    conversationId: { type: Schema.Types.ObjectId, ref: "Conversation", required: true },
    messageId: { type: Schema.Types.ObjectId, ref: "Message", required: true },
    tipo: { type: String, enum: PROPOSAL_SEND_KINDS, required: true },
    status: { type: String, enum: PROPOSAL_SEND_STATUSES, required: true },
    em: { type: Date, required: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    userNome: { type: String, default: null },
})

const proposalSchema = new Schema<IProposal>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        leadId: { type: Schema.Types.ObjectId, ref: "Lead", required: true },
        clientId: { type: Schema.Types.ObjectId, ref: "Client", required: true },
        quoteId: { type: Schema.Types.ObjectId, ref: "Quote", required: true },
        filialId: { type: Schema.Types.ObjectId, ref: "Branch", default: null },
        responsavelId: { type: Schema.Types.ObjectId, ref: "User", default: null },
        numero: { type: String, required: true },
        versao: { type: Number, required: true, min: 1 },
        templateId: { type: Schema.Types.ObjectId, ref: "ProposalTemplate", required: true },
        templateNome: { type: String, required: true },
        categoria: {
            type: new Schema<IProposalCategorySnapshot>({ nome: { type: String, required: true }, titulo: { type: String, required: true }, artigo: { type: String, enum: CATEGORY_ARTICLES, required: true } }, { _id: false }),
            default: null,
        },
        texto: { type: String, required: true },
        validadeDias: { type: Number, required: true },
        validaAte: { type: Date, required: true },
        pagamento: { type: String, default: "" },
        itens: { type: [itemSchema], default: [] },
        total: { type: Number, required: true },
        economia: { type: Number, default: 0 },
        variaveis: { type: Schema.Types.Mixed, default: {} },
        pdf: {
            key: { type: String, required: true },
            fileName: { type: String, required: true },
            size: { type: Number, required: true },
            sha256: { type: String, required: true },
        },
        status: { type: String, enum: PROPOSAL_STATUSES, default: "emitida" },
        substituidaEm: { type: Date, default: null },
        canceladaEm: { type: Date, default: null },
        resposta: {
            // Aceita também os valores antigos (`aceita`/`recusada`) até a migração renomeá-los.
            situacao: { type: String, enum: [...PROPOSAL_RESPONSE_STATUSES, ...Object.keys(LEGACY_RESPONSE_STATUS)], default: "sem_resposta" },
            origem: { type: String, enum: [...PROPOSAL_RESULT_ORIGINS, null], default: null },
            motivo: { type: String, default: null },
            em: { type: Date, default: null },
            userId: { type: Schema.Types.ObjectId, ref: "User", default: null },
            userNome: { type: String, default: null },
        },
        envios: { type: [sendSchema], default: [] },
        criadaPorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
        criadaPorNome: { type: String, default: null },
    },
    { collection: "proposals" },
)

proposalSchema.plugin(auditPlugin)
proposalSchema.index({ companyId: 1, leadId: 1, createdAt: -1 })
proposalSchema.index({ companyId: 1, clientId: 1, createdAt: -1 })
proposalSchema.index({ companyId: 1, numero: 1, versao: 1 }, { unique: true })
proposalSchema.index({ companyId: 1, "envios.messageId": 1 })

export const Proposal: Model<IProposal> = (mongoose.models.Proposal as Model<IProposal>) || mongoose.model<IProposal>("Proposal", proposalSchema)
