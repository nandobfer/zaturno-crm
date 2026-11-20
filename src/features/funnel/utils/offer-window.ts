/**
 * Janela das ofertas de uma cotação (sem I/O; usado no servidor e nas telas): a cotação e a
 * proposta só valem até o fim da oferta mais próxima entre os itens. Item com oferta já encerrada
 * bloqueia gerar e enviar; prazo ou validade além do fim da oferta também. Saídas para o vendedor:
 * atualizar o preço, remover o produto ou reduzir o prazo.
 */

const DAY_MS = 24 * 60 * 60 * 1000

export interface OfferWindowItem {
    itemId: string
    descricao: string
    ofertaNome: string
    /** Fim da vigência (`null` = indeterminada). */
    fim: Date | null
    encerrada: boolean
}

export interface OfferWindow {
    /** Itens cuja oferta já encerrou (ou deixou de valer para a filial do cliente). */
    encerradas: OfferWindowItem[]
    /** Oferta vigente que termina primeiro (define o prazo máximo). */
    proxima: { itemId: string; descricao: string; ofertaNome: string; fim: Date } | null
}

export const EMPTY_WINDOW: OfferWindow = { encerradas: [], proxima: null }

export function offerWindowOf(items: readonly OfferWindowItem[]): OfferWindow {
    const encerradas = items.filter((item) => item.encerrada)
    let proxima: OfferWindow["proxima"] = null
    for (const item of items) {
        if (item.encerrada || !item.fim) continue
        if (!proxima || item.fim.getTime() < proxima.fim.getTime()) proxima = { itemId: item.itemId, descricao: item.descricao, ofertaNome: item.ofertaNome, fim: item.fim }
    }
    return { encerradas, proxima }
}

/** Dias inteiros que cabem até o fim da oferta (validade = agora + dias, nunca depois do fim). */
export function maxDaysUntil(fim: Date, now = new Date()): number {
    return Math.max(0, Math.floor((fim.getTime() - now.getTime()) / DAY_MS))
}

export type OfferWindowIssue =
    | { code: "OFFER_ENDED"; itens: Array<{ itemId: string; descricao: string; ofertaNome: string }> }
    | { code: "VALIDITY_EXCEEDS_OFFER"; maxDias: number; ate: Date; ofertaNome: string; itemId: string; descricao: string }

/**
 * O que impede gerar ou enviar com este prazo (`dias` = validade da proposta ou prazo da cotação;
 * `null` = sem prazo, só a oferta encerrada bloqueia).
 */
export function offerWindowIssue(window: OfferWindow, dias: number | null, now = new Date()): OfferWindowIssue | null {
    if (window.encerradas.length > 0) {
        return { code: "OFFER_ENDED", itens: window.encerradas.map(({ itemId, descricao, ofertaNome }) => ({ itemId, descricao, ofertaNome })) }
    }
    if (dias === null || !window.proxima) return null
    const maxDias = maxDaysUntil(window.proxima.fim, now)
    if (dias <= maxDias) return null
    return { code: "VALIDITY_EXCEEDS_OFFER", maxDias, ate: window.proxima.fim, ofertaNome: window.proxima.ofertaNome, itemId: window.proxima.itemId, descricao: window.proxima.descricao }
}

const brDate = (value: Date) => new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo" }).format(value)

/** Mensagem do bloqueio com as saídas possíveis (D3). `documento`: "proposta" ou "cotação". */
export function offerWindowMessage(issue: OfferWindowIssue, documento: "proposta" | "cotação"): string {
    if (issue.code === "OFFER_ENDED") {
        const lista = issue.itens.map((item) => `${item.descricao} (${item.ofertaNome})`).join(", ")
        const plural = issue.itens.length > 1
        return `${plural ? "As ofertas destes itens terminaram" : "A oferta deste item terminou"}: ${lista}. Atualize o preço ou remova o produto para continuar.`
    }
    const prazo = documento === "proposta" ? "A validade máxima desta proposta" : "O prazo máximo desta cotação"
    if (issue.maxDias < 1) {
        return `A oferta ${issue.ofertaNome} de ${issue.descricao} termina hoje. Atualize o preço ou remova o produto para continuar.`
    }
    return `${prazo} é de ${issue.maxDias} ${issue.maxDias === 1 ? "dia" : "dias"} (até ${brDate(issue.ate)}), quando termina a oferta ${issue.ofertaNome} de ${issue.descricao}. Reduza o prazo, atualize o preço ou remova o produto.`
}
