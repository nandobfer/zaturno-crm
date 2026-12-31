import mongoose, { Schema, type Model, type Types } from "mongoose"
import { CONVERSION_FACTS, type ConversionFact } from "@/features/marketing/conversions/constants"

/** Evento comercial configurado pela empresa (`marketing_event_definitions`, ZC-95): identidade e estado atual. */
export interface IMarketingEventDefinition {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    /** Chave permanente; o nome pode mudar. */
    chave: string
    nome: string
    descricao: string
    acontecimento: ConversionFact
    /** Chave da coluna ou id do tipo de compromisso. */
    referencia: string | null
    ativo: boolean
    versao: number
    createdBy: string
    createdAt: Date
    updatedBy: string
    updatedAt: Date
}

const definitionSchema = new Schema<IMarketingEventDefinition>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        chave: { type: String, required: true, immutable: true },
        nome: { type: String, required: true },
        descricao: { type: String, default: "" },
        acontecimento: { type: String, enum: CONVERSION_FACTS, required: true },
        referencia: { type: String, default: null },
        ativo: { type: Boolean, required: true },
        versao: { type: Number, required: true },
        createdBy: { type: String, required: true },
        createdAt: { type: Date, required: true },
        updatedBy: { type: String, required: true },
        updatedAt: { type: Date, required: true },
    },
    { collection: "marketing_event_definitions" },
)
definitionSchema.index({ companyId: 1, chave: 1 }, { unique: true })
definitionSchema.index({ companyId: 1, ativo: 1, acontecimento: 1, referencia: 1 })

export const MarketingEventDefinition: Model<IMarketingEventDefinition> =
    (mongoose.models.MarketingEventDefinition as Model<IMarketingEventDefinition>) || mongoose.model<IMarketingEventDefinition>("MarketingEventDefinition", definitionSchema)
