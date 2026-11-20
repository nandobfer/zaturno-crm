import mongoose, { Schema, type Model, type Types } from "mongoose"

/**
 * Trecho pesquisável de um documento da base de conhecimento (`sales_agent_knowledge_chunks`): o texto
 * em Markdown de uma página/seção (ou de um grupo de linhas da planilha), com os modelos citados e os
 * produtos do catálogo casados a eles. A consulta do agente usa o índice de texto em português.
 */
export interface ISalesAgentKnowledgeChunk {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    documentId: Types.ObjectId
    versao: number
    ordem: number
    /** Onde o trecho está no documento ("Página 3", "Linhas 21–40"). */
    origem: string
    texto: string
    modelos: string[]
    productIds: Types.ObjectId[]
    createdAt: Date
}

const chunkSchema = new Schema<ISalesAgentKnowledgeChunk>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        documentId: { type: Schema.Types.ObjectId, ref: "SalesAgentKnowledgeDocument", required: true },
        versao: { type: Number, required: true },
        ordem: { type: Number, required: true },
        origem: { type: String, default: "" },
        texto: { type: String, required: true },
        modelos: { type: [String], default: [] },
        productIds: { type: [Schema.Types.ObjectId], default: [] },
        createdAt: { type: Date, default: Date.now },
    },
    { collection: "sales_agent_knowledge_chunks" },
)

chunkSchema.index({ companyId: 1, documentId: 1, versao: 1, ordem: 1 }, { unique: true })
// Índice de texto com prefixo de igualdade na empresa: toda busca filtra pelo `companyId`.
chunkSchema.index({ companyId: 1, texto: "text", modelos: "text" }, { name: "knowledge_text", default_language: "portuguese", language_override: "idiomaTexto", weights: { texto: 1, modelos: 4 } })

export const SalesAgentKnowledgeChunk: Model<ISalesAgentKnowledgeChunk> =
    (mongoose.models.SalesAgentKnowledgeChunk as Model<ISalesAgentKnowledgeChunk>) || mongoose.model<ISalesAgentKnowledgeChunk>("SalesAgentKnowledgeChunk", chunkSchema)
