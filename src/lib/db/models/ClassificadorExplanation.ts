import mongoose, { Schema, type InferSchemaType, type Model, type Types } from "mongoose"

/**
 * Explicação do "Por que {classe}?" escrita pela IA (`classificador_explanations`): uma por cliente e
 * classificação (`classificadoEm`). Refeita só quando a classificação muda; expira em 30 dias.
 */
const explanationSchema = new Schema(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        clientId: { type: Schema.Types.ObjectId, ref: "Client", required: true },
        classificadoEm: { type: Date, required: true },
        texto: { type: String, required: true },
        criadaEm: { type: Date, default: () => new Date() },
    },
    { collection: "classificador_explanations" },
)

explanationSchema.index({ companyId: 1, clientId: 1, classificadoEm: 1 }, { unique: true })
explanationSchema.index({ criadaEm: 1 }, { expireAfterSeconds: 30 * 86_400 })

export type IClassificadorExplanation = InferSchemaType<typeof explanationSchema> & { _id: Types.ObjectId }

export const ClassificadorExplanation: Model<IClassificadorExplanation> =
    (mongoose.models.ClassificadorExplanation as Model<IClassificadorExplanation>) || mongoose.model<IClassificadorExplanation>("ClassificadorExplanation", explanationSchema)
