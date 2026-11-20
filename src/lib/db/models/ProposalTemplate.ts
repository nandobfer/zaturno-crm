import mongoose, { Schema, type Model, type Types } from "mongoose"
import { auditPlugin } from "../plugins/audit.plugin"

/**
 * Modelo de proposta (`proposal_templates`), em Configurações › Vendas: categoria, imagem do topo e
 * texto padrão com variáveis. `filialId: null` = todas as filiais. Validade e condições de
 * pagamento passaram a ser informadas na geração de cada proposta; `validadeDias`/`pagamento`
 * ficam só nos modelos antigos, sem uso. `categoryId: null` = modelo antigo, lido na 1ª categoria.
 */
export interface IProposalTemplateImage {
    key: string
    contentType: string
    atualizadoEm: Date
}

export interface IProposalTemplate {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    filialId: Types.ObjectId | null
    categoryId: Types.ObjectId | null
    nome: string
    texto: string
    validadeDias?: number | null
    pagamento?: string
    imagem: IProposalTemplateImage | null
    /** Nome de quem alterou por último (para a lista; o `updatedBy` guarda o id da conta, `authId`). */
    atualizadoPorNome: string | null
    createdBy?: string
    updatedBy?: string
    createdAt?: Date
    updatedAt?: Date
}

const imageSchema = new Schema<IProposalTemplateImage>(
    { key: { type: String, required: true }, contentType: { type: String, required: true }, atualizadoEm: { type: Date, required: true } },
    { _id: false },
)

const proposalTemplateSchema = new Schema<IProposalTemplate>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        filialId: { type: Schema.Types.ObjectId, ref: "Branch", default: null },
        categoryId: { type: Schema.Types.ObjectId, ref: "ProposalCategory", default: null },
        nome: { type: String, required: true, trim: true, maxlength: 80 },
        texto: { type: String, required: true, maxlength: 5000 },
        validadeDias: { type: Number, default: null, min: 1, max: 365 },
        // Opcional: `required` do Mongoose recusaria o texto vazio.
        pagamento: { type: String, default: "", trim: true, maxlength: 300 },
        imagem: { type: imageSchema, default: null },
        atualizadoPorNome: { type: String, default: null },
    },
    { collection: "proposal_templates" },
)

proposalTemplateSchema.plugin(auditPlugin)
proposalTemplateSchema.index({ companyId: 1, filialId: 1, nome: 1 })
proposalTemplateSchema.index({ companyId: 1, categoryId: 1 })

export const ProposalTemplate: Model<IProposalTemplate> =
    (mongoose.models.ProposalTemplate as Model<IProposalTemplate>) || mongoose.model<IProposalTemplate>("ProposalTemplate", proposalTemplateSchema)
