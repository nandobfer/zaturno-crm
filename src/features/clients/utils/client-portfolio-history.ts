/**
 * Histórico da carteira (issue #86): toda troca do vendedor dono do cliente (`Client.vendedorId`)
 * fica em `Client.carteiraHistorico` — permanente, fora da `audit_logs` (capped). A ficha mostra um
 * período por dono (Bolsão quando sem dono), do mais recente ao mais antigo. Funções puras.
 */

export const PORTFOLIO_EVENTS = ["bolsao", "atribuicao", "vinculo", "venda", "importacao", "devolucao", "edicao", "cadastro", "transferencia", "pedido", "sem_contato", "sem_venda"] as const
export type PortfolioEvent = (typeof PORTFOLIO_EVENTS)[number]

export const PORTFOLIO_HISTORY_EMPTY = "Sem histórico de carteira."

/** Uma troca de dono gravada no cliente (ids como texto). */
export interface PortfolioChange {
    de: string | null
    para: string | null
    em: Date
    evento: PortfolioEvent
    porId: string | null
    /** Dias da regra na devolução por falta de contato (`sem_contato`) ou sem venda (`sem_venda`). */
    dias?: number | null
}

/** Motivo da troca em `setClientSeller` → evento do histórico. */
export function portfolioEventForMotivo(motivo: string): PortfolioEvent {
    if ((PORTFOLIO_EVENTS as readonly string[]).includes(motivo)) return motivo as PortfolioEvent
    return "devolucao"
}

/** Entrada a gravar (`$push`) quando o dono muda; `undefined` quando nada muda. */
export function portfolioHistoryEntry(input: { before: string | null; after: string | null; evento: PortfolioEvent; porId: string | null; now: Date; dias?: number | null }): PortfolioChange | undefined {
    if (input.before === input.after) return undefined
    return { de: input.before, para: input.after, em: input.now, evento: input.evento, porId: input.porId, ...(input.dias ? { dias: input.dias } : {}) }
}

/** "Assumiu do Bolsão", "Atribuído por {nome}", "Devolvido por {nome}", "Transferido por {nome}"… */
export function portfolioEventLabel(evento: PortfolioEvent, porNome: string | null, dias?: number | null): string {
    const por = (text: string) => (porNome ? `${text} por ${porNome}` : text)
    switch (evento) {
        case "bolsao":
            return "Assumiu do Bolsão"
        case "atribuicao":
            return por("Atribuído")
        case "vinculo":
            return "Vinculou o contato"
        case "venda":
            return "Fechou a venda"
        case "importacao":
            return por("Importação de planilha")
        case "devolucao":
            return por("Devolvido")
        case "edicao":
            return por("Alterado")
        case "cadastro":
            return por("Cadastrado")
        case "transferencia":
            return por("Transferido")
        case "pedido":
            return por("Pedido aprovado")
        case "sem_contato":
            return dias ? `Voltou ao Bolsão por ${dias} dias sem contato` : "Voltou ao Bolsão por falta de contato"
        case "sem_venda":
            return dias ? `Voltou ao Bolsão sem venda em ${dias} dias` : "Voltou ao Bolsão sem venda"
    }
}

/** Um período de dono: `donoId` nulo = Bolsão; `desde` nulo = antes do histórico; `ate` nulo = atual. */
export interface PortfolioPeriod {
    id: string
    donoId: string | null
    desde: Date | null
    ate: Date | null
    entrada: string | null
    saida: string | null
}

/**
 * Períodos de dono a partir das trocas: cada troca abre o período de quem entrou (e fecha o anterior).
 * O dono que já existia antes da primeira troca ganha um período sem "desde". Mais recente primeiro.
 */
export function buildPortfolioPeriods(changes: PortfolioChange[], names: Map<string, string>): PortfolioPeriod[] {
    const sorted = [...changes].sort((a, b) => a.em.getTime() - b.em.getTime())
    const label = (change: PortfolioChange) => portfolioEventLabel(change.evento, change.porId ? (names.get(change.porId) ?? null) : null, change.dias)
    const periods: PortfolioPeriod[] = []
    const first = sorted[0]
    if (first?.de) periods.push({ id: "antes", donoId: first.de, desde: null, ate: first.em, entrada: null, saida: label(first) })
    sorted.forEach((change, index) => {
        const next = sorted[index + 1]
        periods.push({ id: `p-${index}`, donoId: change.para, desde: change.em, ate: next?.em ?? null, entrada: label(change), saida: next ? label(next) : null })
    })
    return periods.reverse()
}
