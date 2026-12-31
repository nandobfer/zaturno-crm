import mongoose, { Schema, type Model, type Types } from "mongoose"
import { CONVERSION_FACTS, type ConversionFact } from "@/features/marketing/conversions/constants"

/** Versão imutável de um evento (`marketing_event_versions`, ZC-95). Só `fim` é gravado depois, quando outra a substitui. */
export interface IMarketingEventVersion {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    definitionId: Types.ObjectId
    versao: number
    nome: string
    descricao: string
    acontecimento: ConversionFact
    referencia: string | null
    /** Nome da coluna ou do tipo quando a versão foi gravada: não acompanha renomeação nem remoção. */
    referenciaNome: string | null
    ativo: boolean
    /** Vale para fatos em [inicio, fim). */
    inicio: Date
    fim: Date | null
    autor: string
}

const versionSchema = new Schema<IMarketingEventVersion>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        definitionId: { type: Schema.Types.ObjectId, ref: "MarketingEventDefinition", required: true },
        versao: { type: Number, required: true },
        nome: { type: String, required: true },
        descricao: { type: String, default: "" },
        acontecimento: { type: String, enum: CONVERSION_FACTS, required: true },
        referencia: { type: String, default: null },
        referenciaNome: { type: String, default: null },
        ativo: { type: Boolean, required: true },
        inicio: { type: Date, required: true },
        fim: { type: Date, default: null },
        autor: { type: String, required: true },
    },
    { collection: "marketing_event_versions" },
)
versionSchema.index({ companyId: 1, definitionId: 1, versao: 1 }, { unique: true })
versionSchema.index({ companyId: 1, ativo: 1, acontecimento: 1, inicio: 1 })

export const MarketingEventVersion: Model<IMarketingEventVersion> =
    (mongoose.models.MarketingEventVersion as Model<IMarketingEventVersion>) || mongoose.model<IMarketingEventVersion>("MarketingEventVersion", versionSchema)
