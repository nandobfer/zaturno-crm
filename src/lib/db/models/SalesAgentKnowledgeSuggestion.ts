import mongoose, { Schema, type Model, type Types } from "mongoose"

export const KNOWLEDGE_SUGGESTION_TYPES = ["familia", "ficha", "atributo", "valor"] as const
export type KnowledgeSuggestionType = (typeof KNOWLEDGE_SUGGESTION_TYPES)[number]
export const KNOWLEDGE_SUGGESTION_STATES = ["pendente", "aceita", "recusada", "obsoleta"] as const
export type KnowledgeSuggestionState = (typeof KNOWLEDGE_SUGGESTION_STATES)[number]

/**
 * Sugestão da IA a partir de um documento da base (`sales_agent_knowledge_suggestions`): família nova,
 * ficha de família, atributo novo ou valor de atributo de um produto. A impressão digital (tipo + alvo +
 * valor normalizados) é ÚNICA por empresa: aceita ou recusada, nunca volta — nem ao ler o documento de
 * novo, nem vinda de outro documento.
 */
export interface ISalesAgentKnowledgeSuggestion {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    documentId: Types.ObjectId
    versao: number
    tipo: KnowledgeSuggestionType
    fingerprint: string
    /** Família (familia/ficha), rótulo do atributo novo (atributo) ou produto + atributo (valor). */
    familia: string | null
    productId: Types.ObjectId | null
    /** Atributo do valor: chave do existente, ou `null` com o rótulo do atributo novo de que depende. */
    atributoChave: string | null
    atributoRotulo: string | null
    /** Ficha: campos da ficha; atributo novo: { tipo, opcoes }; valor: texto. */
    dados: Record<string, unknown>
    valor: string | null
    /** Trecho do documento de onde a informação saiu. */
    trecho: string
    estado: KnowledgeSuggestionState
    decididaPor: string | null
    decididaEm: Date | null
    createdAt: Date
    updatedAt: Date
}

const suggestionSchema = new Schema<ISalesAgentKnowledgeSuggestion>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        documentId: { type: Schema.Types.ObjectId, ref: "SalesAgentKnowledgeDocument", required: true },
        versao: { type: Number, required: true },
        tipo: { type: String, enum: KNOWLEDGE_SUGGESTION_TYPES, required: true },
        fingerprint: { type: String, required: true },
        familia: { type: String, default: null },
        productId: { type: Schema.Types.ObjectId, ref: "Product", default: null },
        atributoChave: { type: String, default: null },
        atributoRotulo: { type: String, default: null },
        dados: { type: Schema.Types.Mixed, default: {} },
        valor: { type: String, default: null },
        trecho: { type: String, default: "" },
        estado: { type: String, enum: KNOWLEDGE_SUGGESTION_STATES, default: "pendente" },
        decididaPor: { type: String, default: null },
        decididaEm: { type: Date, default: null },
        createdAt: { type: Date, default: Date.now },
        updatedAt: { type: Date, default: Date.now },
    },
    { collection: "sales_agent_knowledge_suggestions", minimize: false },
)

suggestionSchema.index({ companyId: 1, fingerprint: 1 }, { unique: true })
suggestionSchema.index({ companyId: 1, documentId: 1, estado: 1, tipo: 1 })

export const SalesAgentKnowledgeSuggestion: Model<ISalesAgentKnowledgeSuggestion> =
    (mongoose.models.SalesAgentKnowledgeSuggestion as Model<ISalesAgentKnowledgeSuggestion>) ||
    mongoose.model<ISalesAgentKnowledgeSuggestion>("SalesAgentKnowledgeSuggestion", suggestionSchema)
