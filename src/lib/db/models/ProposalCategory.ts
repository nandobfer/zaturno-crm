import mongoose, { Schema, type Model, type Types } from "mongoose"
import { auditPlugin } from "../plugins/audit.plugin"
import { CATEGORY_ARTICLES, type CategoryArticle } from "@/features/proposals/constants"

/**
 * Categoria dos modelos de proposta (`proposal_categories`, RN-036): agrupa os modelos e dá o
 * título do documento. `nome` no plural ("Orçamentos"), `titulo` no singular ("Orçamento") e o
 * `artigo` ("a"/"o") que define o gênero dos selos e das mensagens. `nomeNormalizado` (sem acento e
 * maiúsculas) garante o nome único na empresa.
 */
export interface IProposalCategory {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    nome: string
    nomeNormalizado: string
    titulo: string
    artigo: CategoryArticle
    ordem: number
    createdAt?: Date
    updatedAt?: Date
}

const proposalCategorySchema = new Schema<IProposalCategory>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        nome: { type: String, required: true, trim: true, maxlength: 40 },
        nomeNormalizado: { type: String, required: true },
        titulo: { type: String, required: true, trim: true, maxlength: 40 },
        artigo: { type: String, enum: CATEGORY_ARTICLES, required: true },
        ordem: { type: Number, default: 0 },
    },
    { collection: "proposal_categories" },
)

proposalCategorySchema.plugin(auditPlugin)
proposalCategorySchema.index({ companyId: 1, nomeNormalizado: 1 }, { unique: true })
proposalCategorySchema.index({ companyId: 1, ordem: 1 })

export const ProposalCategory: Model<IProposalCategory> =
    (mongoose.models.ProposalCategory as Model<IProposalCategory>) || mongoose.model<IProposalCategory>("ProposalCategory", proposalCategorySchema)
