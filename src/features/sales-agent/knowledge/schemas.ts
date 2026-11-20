import { z } from "zod"
import { cardInputSchema } from "../schemas"
import { KNOWLEDGE_DESCRIPTION_MAX, KNOWLEDGE_NAME_MAX } from "./constants"

/** Base de conhecimento — mesmos schemas na tela e na API. */

const objectId = z.string().regex(/^[a-f0-9]{24}$/i, "Identificador inválido")

/** Nome e descrição do documento (formulário "Adicionar documento"). */
export const knowledgeDocumentFormSchema = z.object({
    nome: z.string().trim().min(1, "Informe o nome").max(KNOWLEDGE_NAME_MAX, `Até ${KNOWLEDGE_NAME_MAX} caracteres`),
    descricao: z.string().trim().max(KNOWLEDGE_DESCRIPTION_MAX, `Até ${KNOWLEDGE_DESCRIPTION_MAX} caracteres`).default(""),
})
export type KnowledgeDocumentForm = z.infer<typeof knowledgeDocumentFormSchema>

const fileFields = {
    nomeArquivo: z.string().trim().min(1, "Escolha o arquivo").max(200),
    tamanho: z.number().int().min(0),
}

/**
 * URL assinada de envio (PUT direto ao storage, STD-038). Sem `documentId` = documento novo (valida
 * nome e contagem); com ele = troca do arquivo de um documento existente.
 */
export const knowledgeUploadUrlSchema = z.object({
    documentId: objectId.nullable().default(null),
    nome: knowledgeDocumentFormSchema.shape.nome.optional(),
    ...fileFields,
})
export type KnowledgeUploadUrlInput = z.infer<typeof knowledgeUploadUrlSchema>

/** Confirma o envio e cria o documento (o arquivo já está no storage). */
export const knowledgeCreateSchema = knowledgeDocumentFormSchema.extend({ documentId: objectId, key: z.string().min(1).max(500), nomeArquivo: fileFields.nomeArquivo })
export type KnowledgeCreateInput = z.infer<typeof knowledgeCreateSchema>

/** Ativar/inativar ou trocar o arquivo. */
export const knowledgeUpdateSchema = z
    .object({
        ativo: z.boolean().optional(),
        arquivo: z.object({ key: z.string().min(1).max(500), nomeArquivo: fileFields.nomeArquivo }).optional(),
    })
    .refine((value) => value.ativo !== undefined || value.arquivo !== undefined, "Nada para alterar")
export type KnowledgeUpdateInput = z.infer<typeof knowledgeUpdateSchema>

/** Aceitar ou recusar sugestões (por linha ou em lote). A ficha pode ser editada antes de aceitar. */
export const knowledgeDecisionSchema = z.object({
    ids: z.array(objectId).min(1, "Selecione ao menos uma sugestão").max(500, "Até 500 por vez"),
    decisao: z.enum(["aceitar", "recusar"]),
    ficha: cardInputSchema.optional(),
})
export type KnowledgeDecisionInput = z.infer<typeof knowledgeDecisionSchema>
