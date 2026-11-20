import { z } from "zod"

/**
 * Contrato genérico da importação por planilha (padrão da importação de fretes do Smart Desk):
 * modelo → upload → `validate` no servidor (cada linha classificada) → prévia → `import`
 * gravando só as linhas válidas.
 */

/** Limite de linhas por arquivo (acima disso a planilha é recusada inteira). */
export const MAX_IMPORT_ROWS = 5000

/** `sem_alteracao`: a linha bate com o que já está gravado (só quem compara usa; não é reenviada). */
export type ImportRowStatus = "nova" | "atualizacao" | "sem_alteracao" | "erro"

/** Linha crua lida da planilha: cabeçalho normalizado → valor da célula. */
export type RawImportRow = Record<string, string | number | boolean | null>

export interface ValidatedImportRow<TData = RawImportRow> {
    /** Número da linha na planilha (a primeira linha de dados é a 2). */
    linha: number
    status: ImportRowStatus
    /** Motivo do erro (pt-BR) quando `status === "erro"`. */
    motivo?: string
    /** Ressalva de uma linha válida (pt-BR), ex.: campos que a fonte de dados mantém. */
    aviso?: string
    /** Dados normalizados que serão reenviados na confirmação. */
    dados: TData
}

export interface ImportTotals {
    nova: number
    atualizacao: number
    /** Só aparece quando alguma linha vem sem alteração. */
    sem_alteracao?: number
    erro: number
}

export interface ImportValidationResult<TData = RawImportRow> {
    rows: ValidatedImportRow<TData>[]
    totais: ImportTotals
}

export interface ImportExecutionResult {
    criadas: number
    atualizadas: number
    recusadas: number
    /** Motivos das linhas recusadas na revalidação do servidor. */
    erros?: Array<{ linha: number; motivo: string }>
}

const cellSchema = z.union([z.string(), z.number(), z.boolean(), z.null()])

/** Corpo de `validate` e `import`: as linhas cruas (o servidor sempre revalida). */
export const importRowsBodySchema = z.object({
    arquivoNome: z.string().trim().max(200).optional(),
    rows: z
        .array(z.record(z.string(), cellSchema))
        .min(1, "A planilha não tem linhas para importar.")
        .max(MAX_IMPORT_ROWS, `A planilha excede o limite de ${MAX_IMPORT_ROWS.toLocaleString("pt-BR")} linhas.`),
})

export type ImportRowsBody = z.infer<typeof importRowsBodySchema>

export function countTotals(rows: ReadonlyArray<{ status: ImportRowStatus }>): ImportTotals {
    const totals: ImportTotals = { nova: 0, atualizacao: 0, erro: 0 }
    for (const row of rows) totals[row.status] = (totals[row.status] ?? 0) + 1
    return totals
}

/** Linhas que a confirmação grava: nem erro nem sem alteração. */
export const isValidImportRow = (row: { status: ImportRowStatus }) => row.status !== "erro" && row.status !== "sem_alteracao"
