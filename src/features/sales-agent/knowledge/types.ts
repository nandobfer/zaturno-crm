import type { AiFeatureAvailability } from "@/features/ai/types"
import type { KnowledgeSuggestionType } from "@/lib/db/models/SalesAgentKnowledgeSuggestion"
import type { KnowledgeFormat, KnowledgeReadingState, KnowledgeStatus } from "./constants"

/** Linha da lista de documentos da base de conhecimento. */
export interface KnowledgeDocumentDto {
    id: string
    nome: string
    descricao: string
    formato: KnowledgeFormat
    nomeArquivo: string
    tamanho: number
    enviadoEm: string
    enviadoPor: string | null
    ativo: boolean
    status: KnowledgeStatus
    leitura: { estado: KnowledgeReadingState; lidas: number; total: number; paginas: number | null; erro: string | null }
    sugestoesPendentes: number
}

export interface KnowledgeBaseDto {
    documentos: KnowledgeDocumentDto[]
    limite: number
    /** Uso de IA "Leitura de documentos" (sem ele, o envio é recusado). */
    leitura: AiFeatureAvailability
}

export interface KnowledgeUploadUrlDto {
    documentId: string
    key: string
    uploadUrl: string
    mimeType: string
}

/** Sugestão na revisão do documento. */
export interface KnowledgeSuggestionDto {
    id: string
    tipo: KnowledgeSuggestionType
    familia: string | null
    produto: { id: string; nome: string; sku: string | null } | null
    atributo: { chave: string | null; rotulo: string } | null
    valor: string | null
    dados: Record<string, unknown>
    trecho: string
    /** Valor de um atributo novo ainda não aceito: só pode ser aceito depois dele. */
    aguardaAtributo: boolean
}

export interface KnowledgeSuggestionsDto {
    documento: { id: string; nome: string }
    familias: KnowledgeSuggestionDto[]
    fichas: KnowledgeSuggestionDto[]
    /** Atributos novos primeiro, depois os valores. */
    atributos: KnowledgeSuggestionDto[]
    /** Quem não gerencia Configurações › Produtos vê famílias e atributos sem poder decidir. */
    podeAlterarProdutos: boolean
}

export interface KnowledgeDecisionResultDto {
    aceitas: number
    recusadas: number
    /** Sugestões que não puderam ser aceitas, com o motivo (ex.: "Já preenchido"). */
    falhas: Array<{ id: string; motivo: string }>
}

/** Trecho devolvido ao agente (e ao rastro do Simulador). */
export interface KnowledgeSnippet {
    documento: string
    origem: string
    texto: string
}
