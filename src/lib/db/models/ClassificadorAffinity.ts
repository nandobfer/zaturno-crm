import mongoose, { Schema, type InferSchemaType, type Model, type Types } from "mongoose"

/**
 * Par de produtos afins da empresa (`classificador_affinities`): produtos que costumam ser comprados
 * juntos, sem ordem (`produtoA` < `produtoB`), únicos por empresa — sugerir de novo nunca duplica. Par
 * sugerido pela IA nasce inativo (selo até alguém ativar); só pares ativos, com os dois produtos
 * ativos no catálogo, valem na indicação.
 */
const affinitySchema = new Schema(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        produtoA: { type: Schema.Types.ObjectId, ref: "Product", required: true },
        produtoB: { type: Schema.Types.ObjectId, ref: "Product", required: true },
        justificativa: { type: String, trim: true, default: "" },
        ativo: { type: Boolean, default: false },
        sugeridoPorIa: { type: Boolean, default: false },
        /** Clientes que compraram os dois produtos (na sugestão). */
        clientes: { type: Number, default: null },
        criadoPor: { type: String, default: null },
        criadoEm: { type: Date, default: () => new Date() },
        atualizadoEm: { type: Date, default: () => new Date() },
    },
    { collection: "classificador_affinities" },
)

affinitySchema.index({ companyId: 1, produtoA: 1, produtoB: 1 }, { unique: true })
affinitySchema.index({ companyId: 1, ativo: 1 })

export type IClassificadorAffinity = InferSchemaType<typeof affinitySchema> & { _id: Types.ObjectId }

export const ClassificadorAffinity: Model<IClassificadorAffinity> =
    (mongoose.models.ClassificadorAffinity as Model<IClassificadorAffinity>) || mongoose.model<IClassificadorAffinity>("ClassificadorAffinity", affinitySchema)
