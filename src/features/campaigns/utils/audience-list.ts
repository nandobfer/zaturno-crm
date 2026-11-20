import type { AudienceListPreviewDto, AudienceListRowStatus } from "../types"

type Cell = string | number | boolean | null | undefined

/**
 * CNPJ/CPF de uma linha da planilha (colunas `CNPJ/CPF`, `Documento`, `CNPJ` ou `CPF`). Número sem os
 * zeros à esquerda (célula numérica do Excel) é completado: até 11 dígitos vira CPF, acima, CNPJ.
 */
export function documentFromRow(row: Record<string, Cell>): string {
    const raw = row.cnpj_cpf ?? row.documento ?? row.cpf_cnpj ?? row.cnpj ?? row.cpf ?? null
    if (raw === null || raw === undefined || typeof raw === "boolean") return ""
    if (typeof raw === "number") {
        const digits = String(Math.trunc(raw))
        return digits.padStart(digits.length <= 11 ? 11 : 14, "0")
    }
    return String(raw).trim()
}

/** Classificação PURA das linhas da lista importada (a ordem das linhas é mantida). */
export function classifyAudienceList(
    linhas: ReadonlyArray<{ linha: number; documento: string }>,
    /** Clientes da empresa por documento (só dígitos). */
    byDocument: ReadonlyMap<string, { id: string; razaoSocial: string }>,
    /** Ids dos clientes no escopo de quem importa. */
    inScope: ReadonlySet<string>,
): AudienceListPreviewDto {
    const seen = new Set<string>()
    let encontrados = 0
    const rows = linhas.map(({ linha, documento }) => {
        const digits = documento.replace(/\D/g, "")
        const valid = digits.length === 11 || digits.length === 14
        const client = valid ? (byDocument.get(digits) ?? null) : null
        let status: AudienceListRowStatus
        if (!valid) status = "invalido"
        else if (seen.has(digits)) status = "repetido"
        else if (!client) status = "nao_encontrado"
        else if (!inScope.has(client.id)) status = "fora_escopo"
        else status = "encontrado"
        if (valid) seen.add(digits)
        if (status === "encontrado") encontrados += 1
        return { linha, documento: digits || documento, status, cliente: status === "encontrado" || status === "fora_escopo" ? client : null }
    })
    return { linhas: rows, encontrados }
}

export const AUDIENCE_LIST_STATUS_LABEL: Record<AudienceListRowStatus, string> = {
    encontrado: "Cliente encontrado",
    nao_encontrado: "Não encontrado",
    fora_escopo: "Fora da sua carteira/filial",
    repetido: "Repetido",
    invalido: "CNPJ/CPF inválido",
}
