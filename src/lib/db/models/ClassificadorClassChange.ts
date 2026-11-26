import mongoose, { Schema, type InferSchemaType, type Model, type Types } from "mongoose"

/**
 * Mudança de classe do Classificador (`classificador_class_changes`): data, classe anterior e nova, com nome e
 * cor gravados no momento (renomear ou recolorir a classe não muda o histórico). `null` = "Sem classe".
 * Ligar o Classificador pela primeira vez não gera mudança.
 */
const classSnapshot = new Schema({ id: { type: Schema.Types.ObjectId, default: null }, nome: { type: String, required: true }, cor: { type: String, required: true } }, { _id: false })

const classChangeSchema = new Schema(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        clientId: { type: Schema.Types.ObjectId, ref: "Client", required: true },
        em: { type: Date, required: true },
        de: { type: classSnapshot, default: null },
        para: { type: classSnapshot, default: null },
    },
    { collection: "classificador_class_changes" },
)

classChangeSchema.index({ companyId: 1, clientId: 1, em: -1 })

export type IClassificadorClassChange = InferSchemaType<typeof classChangeSchema> & { _id: Types.ObjectId }

export const ClassificadorClassChange: Model<IClassificadorClassChange> =
    (mongoose.models.ClassificadorClassChange as Model<IClassificadorClassChange>) || mongoose.model<IClassificadorClassChange>("ClassificadorClassChange", classChangeSchema)
