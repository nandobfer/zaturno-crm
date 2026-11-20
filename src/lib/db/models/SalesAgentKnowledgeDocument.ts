import mongoose, { Schema, type Model, type Types } from "mongoose"
import { KNOWLEDGE_FORMATS, KNOWLEDGE_READING_STATES, type KnowledgeFormat, type KnowledgeReadingState } from "@/features/sales-agent/knowledge/constants"

/**
 * Documento da base de conhecimento do Agente Vendedor (`sales_agent_knowledge_documents`, issue #285).
 * `ativo` é o liga/desliga da pessoa; `leitura` é o andamento da leitura pela IA (o status da tela sai
 * dos dois). Trocar o arquivo sobe `leitura.versao`: resultado de uma versão antiga é descartado.
 */
export interface ISalesAgentKnowledgeDocument {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    nome: string
    /** Nome sem acento e caixa (unicidade na empresa). */
    nomeChave: string
    descricao: string
    ativo: boolean
    arquivo: { key: string; nomeOriginal: string; mimeType: string; tamanho: number; formato: KnowledgeFormat }
    leitura: {
        estado: KnowledgeReadingState
        versao: number
        /** Unidades de leitura (lotes de páginas do PDF; 1 nos demais formatos) e quantas já foram. */
        unidadesTotal: number
        unidadesLidas: number
        /** Páginas do PDF (ou linhas da planilha), quando conhecidas. */
        paginas: number | null
        /** Mensagem pt-BR do erro na leitura. */
        erro: string | null
        tentativas: number
        lockedUntil: Date | null
        iniciadaEm: Date | null
        concluidaEm: Date | null
        /** Janelas de texto já analisadas para as sugestões (a análise também é retomável). */
        janelasAnalisadas: number
        /** Sugestões pendentes geradas na última leitura (toast "{nome} lido. {n} sugestões…"). */
        sugestoes: number
    }
    enviadoPor: { userId: string; nome: string | null }
    createdBy: string
    updatedBy: string
    createdAt: Date
    updatedAt: Date
}

const documentSchema = new Schema<ISalesAgentKnowledgeDocument>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        nome: { type: String, required: true },
        nomeChave: { type: String, required: true },
        descricao: { type: String, default: "" },
        ativo: { type: Boolean, default: true },
        arquivo: {
            key: { type: String, required: true },
            nomeOriginal: { type: String, required: true },
            mimeType: { type: String, required: true },
            tamanho: { type: Number, required: true },
            formato: { type: String, enum: KNOWLEDGE_FORMATS, required: true },
        },
        leitura: {
            estado: { type: String, enum: KNOWLEDGE_READING_STATES, default: "pendente" },
            versao: { type: Number, default: 1 },
            unidadesTotal: { type: Number, default: 0 },
            unidadesLidas: { type: Number, default: 0 },
            paginas: { type: Number, default: null },
            erro: { type: String, default: null },
            tentativas: { type: Number, default: 0 },
            lockedUntil: { type: Date, default: null },
            iniciadaEm: { type: Date, default: null },
            concluidaEm: { type: Date, default: null },
            janelasAnalisadas: { type: Number, default: 0 },
            sugestoes: { type: Number, default: 0 },
        },
        enviadoPor: { userId: { type: String, required: true }, nome: { type: String, default: null } },
        createdBy: { type: String, required: true },
        updatedBy: { type: String, required: true },
        createdAt: { type: Date, default: Date.now },
        updatedAt: { type: Date, default: Date.now },
    },
    { collection: "sales_agent_knowledge_documents" },
)

documentSchema.index({ companyId: 1, nomeChave: 1 }, { unique: true })

export const SalesAgentKnowledgeDocument: Model<ISalesAgentKnowledgeDocument> =
    (mongoose.models.SalesAgentKnowledgeDocument as Model<ISalesAgentKnowledgeDocument>) ||
    mongoose.model<ISalesAgentKnowledgeDocument>("SalesAgentKnowledgeDocument", documentSchema)
