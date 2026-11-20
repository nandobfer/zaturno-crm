import mongoose, { Schema, type Model, type Types } from "mongoose"

/**
 * Ficha de conhecimento de uma FAMÍLIA de produtos (`sales_agent_cards`): um valor do atributo
 * escolhido como família. O agente só usa fichas ativas; a sugerida pela IA nasce inativa com o
 * selo `sugeridaPorIa`, que sai quando alguém salva a ficha.
 */
export interface ISalesAgentCard {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    familia: string
    paraQueServe: string
    quandoIndicar: string
    quandoNaoIndicar: string
    diferenciais: string[]
    faq: Array<{ pergunta: string; resposta: string }>
    familiaSuperior: string | null
    ativa: boolean
    sugeridaPorIa: boolean
    updatedBy: string
    createdAt: Date
    updatedAt: Date
}

const salesAgentCardSchema = new Schema<ISalesAgentCard>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        familia: { type: String, required: true },
        paraQueServe: { type: String, default: "" },
        quandoIndicar: { type: String, default: "" },
        quandoNaoIndicar: { type: String, default: "" },
        diferenciais: { type: [String], default: [] },
        faq: { type: [new Schema({ pergunta: String, resposta: String }, { _id: false })], default: [] },
        familiaSuperior: { type: String, default: null },
        ativa: { type: Boolean, default: false },
        sugeridaPorIa: { type: Boolean, default: false },
        updatedBy: { type: String, required: true },
        createdAt: { type: Date, default: Date.now },
        updatedAt: { type: Date, default: Date.now },
    },
    { collection: "sales_agent_cards" },
)

salesAgentCardSchema.index({ companyId: 1, familia: 1 }, { unique: true })

export const SalesAgentCard: Model<ISalesAgentCard> =
    (mongoose.models.SalesAgentCard as Model<ISalesAgentCard>) || mongoose.model<ISalesAgentCard>("SalesAgentCard", salesAgentCardSchema)
