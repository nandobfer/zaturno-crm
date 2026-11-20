import mongoose, { Schema, type InferSchemaType, type Model, type Types } from "mongoose"

/**
 * Categoria dos cursos do Aprender (GLOBAL, sem `companyId`). Nunca é excluída, só desativada.
 * `nomeNormalizado` (minúsculo, sem acento e sem espaços nas pontas) garante o nome único sem diferenciar maiúsculas.
 */
const learningCategorySchema = new Schema(
    {
        nome: { type: String, required: true, trim: true, maxlength: 40 },
        nomeNormalizado: { type: String, required: true, unique: true },
        ativa: { type: Boolean, default: true },
    },
    { collection: "learning_categories", timestamps: true },
)

export type ILearningCategory = InferSchemaType<typeof learningCategorySchema> & { _id: Types.ObjectId }

export const LearningCategory: Model<ILearningCategory> =
    (mongoose.models.LearningCategory as Model<ILearningCategory>) || mongoose.model<ILearningCategory>("LearningCategory", learningCategorySchema)
