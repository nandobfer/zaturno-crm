/**
 * Textos da transferência em lote (issue #88). Funções puras, usadas pela prévia da confirmação e
 * pelo resumo depois de transferir.
 */

export interface TransferOrigin {
    id: string | null
    nome: string
    total: number
}

const clientes = (n: number) => (n === 1 ? "1 cliente" : `${n} clientes`)

/** "{n} clientes saem de {nome} e vão para {nome}" (uma origem) ou "{n} clientes vão para {nome}". */
export function transferHeadline(input: { elegiveis: number; origens: readonly TransferOrigin[]; paraNome: string }): string {
    const { elegiveis, origens, paraNome } = input
    const vao = elegiveis === 1 ? "vai" : "vão"
    if (origens.length === 1) {
        const origem = origens[0]!
        const sai = elegiveis === 1 ? "sai" : "saem"
        return origem.id ? `${clientes(elegiveis)} ${sai} de ${origem.nome} e ${vao} para ${paraNome}` : `${clientes(elegiveis)} ${sai} do Bolsão e ${vao} para ${paraNome}`
    }
    return `${clientes(elegiveis)} ${vao} para ${paraNome}`
}

/** "{k} clientes de filial sem acesso de {nome} ficam de fora". */
export function transferLeftOutText(foraDaFilial: number, paraNome: string): string | null {
    if (!foraDaFilial) return null
    return foraDaFilial === 1 ? `1 cliente de filial sem acesso de ${paraNome} fica de fora` : `${foraDaFilial} clientes de filial sem acesso de ${paraNome} ficam de fora`
}

export const TRANSFER_SKIP_REASONS = ["fora_da_filial", "fora_do_escopo", "ja_e_do_destino", "alterado", "erro"] as const
export type TransferSkipReason = (typeof TRANSFER_SKIP_REASONS)[number]

const SKIP_LABELS: Record<TransferSkipReason, string> = {
    fora_da_filial: "filial sem acesso do vendedor",
    fora_do_escopo: "fora das suas filiais",
    ja_e_do_destino: "já eram do vendedor",
    alterado: "o dono mudou durante a transferência",
    erro: "falha ao transferir",
}

export interface TransferResult {
    transferidos: number
    conversas: number
    ignorados: Array<{ id: string; motivo: TransferSkipReason }>
}

export function mergeTransferResults(results: readonly TransferResult[]): TransferResult {
    return {
        transferidos: results.reduce((sum, item) => sum + item.transferidos, 0),
        conversas: results.reduce((sum, item) => sum + item.conversas, 0),
        ignorados: results.flatMap((item) => item.ignorados),
    }
}

/** Resumo do toast: título e uma linha por motivo dos ignorados. */
export function transferSummary(result: TransferResult, paraNome: string): { title: string; lines: string[] } {
    const title = result.transferidos ? `${clientes(result.transferidos)} ${result.transferidos === 1 ? "transferido" : "transferidos"} para ${paraNome}` : "Nenhum cliente foi transferido"
    const counts = new Map<TransferSkipReason, number>()
    for (const item of result.ignorados) counts.set(item.motivo, (counts.get(item.motivo) ?? 0) + 1)
    const lines = [...counts].map(([motivo, total]) => `${clientes(total)} de fora: ${SKIP_LABELS[motivo]}`)
    return { title, lines }
}
