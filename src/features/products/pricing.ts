import { brasiliaDay, brasiliaDayStart } from "@/features/offers/constants"

/**
 * Preço do produto por UF, condição de pagamento e vigência (ADR 0004). Puro (sem Mongoose): a
 * mesma regra no servidor e na tela.
 *
 * - Uma linha por UF + início de vigência; `uf: "*"` é "Todas as UFs" (vale quando a UF não tem
 *   preço próprio vigente).
 * - Vale a linha de maior `vigenteDesde` ≤ data; as futuras ficam agendadas.
 * - `valores` por chave de condição de pagamento; `a_vista` é a condição base (o preço cheio, sobre
 *   o qual as ofertas aplicam desconto) e sempre existe.
 */

export const ALL_UFS = "*"
export const BASE_CONDITION = "a_vista"

export interface ProductPriceEntry {
    uf: string
    vigenteDesde: Date | string
    valores: Record<string, number>
    importacaoId?: unknown
}

interface ResolveOptions {
    uf?: string
    condicao?: string
    data?: Date
}

/** Linha vigente da UF em `data` (sem cair para "Todas as UFs"). */
function currentEntry(precos: readonly ProductPriceEntry[], uf: string, data: Date): ProductPriceEntry | null {
    let best: ProductPriceEntry | null = null
    for (const entry of precos) {
        if (entry.uf !== uf) continue
        const desde = new Date(entry.vigenteDesde).getTime()
        if (desde > data.getTime()) continue
        if (!best || desde > new Date(best.vigenteDesde).getTime()) best = entry
    }
    return best
}

/** Preço vigente da condição na UF (cai para "Todas as UFs"); `null` = sem preço. */
export function resolvePrice(precos: readonly ProductPriceEntry[] | null | undefined, { uf = ALL_UFS, condicao = BASE_CONDITION, data = new Date() }: ResolveOptions = {}): number | null {
    const list = precos ?? []
    const entry = currentEntry(list, uf, data) ?? (uf === ALL_UFS ? null : currentEntry(list, ALL_UFS, data))
    const valor = entry?.valores[condicao]
    return typeof valor === "number" ? valor : null
}

/** Linha do preço base (`a_vista`) de uma UF a partir de um dia (`yyyy-MM-dd`, Brasília); `null` = sem preço. */
export interface BasePriceRow {
    uf: string
    desde: string
    valor: number | null
}

/**
 * Linha do tempo do preço base por UF a partir de `data`: a linha vigente de cada UF (inclusive
 * "Todas as UFs") e as agendadas depois dela. É o que as ofertas usam para o preço por UF ao longo
 * da vigência (`features/offers/pricing.ts`). Linha sem a condição base = sem preço na UF (não cai
 * para "*").
 */
export function basePriceTimeline(precos: readonly ProductPriceEntry[] | null | undefined, data = new Date(), condicao: string = BASE_CONDITION): BasePriceRow[] {
    const list = precos ?? []
    const rows: BasePriceRow[] = []
    for (const entry of list) {
        const current = currentEntry(list, entry.uf, data)
        if (entry !== current && new Date(entry.vigenteDesde).getTime() <= data.getTime()) continue
        const valor = entry.valores[condicao]
        rows.push({ uf: entry.uf, desde: brasiliaDay(entry.vigenteDesde), valor: typeof valor === "number" ? valor : null })
    }
    return rows.sort((a, b) => a.desde.localeCompare(b.desde) || a.uf.localeCompare(b.uf))
}

/**
 * A mesma linha do tempo para cada condição além da base (chave → linhas), só as que o produto tem
 * em alguma linha de preço. É contra ela que a oferta confere os valores das parcelas (#267).
 */
export function conditionTimelines(precos: readonly ProductPriceEntry[] | null | undefined, data = new Date()): Record<string, BasePriceRow[]> {
    const chaves = new Set((precos ?? []).flatMap((entry) => Object.keys(entry.valores ?? {})).filter((chave) => chave !== BASE_CONDITION))
    return Object.fromEntries([...chaves].map((chave) => [chave, basePriceTimeline(precos, data, chave)]))
}

// ponytail: 0 quando não há preço; vale enquanto todo produto tem a linha "Todas as UFs" (fase 1).
// A fase 7 troca os consumidores pela UF da filial e trata "sem preço nesta UF".
/** Preço cheio de "Todas as UFs" hoje — o `preco` exibido e usado pelas ofertas. */
export function basePrice(precos: readonly ProductPriceEntry[] | null | undefined, data = new Date()): number {
    return resolvePrice(precos, { data }) ?? 0
}

/**
 * Grava o preço base (tela, planilha e API com um só `preco`): linha "Todas as UFs" a partir de
 * hoje (Brasília), mantendo as demais condições da linha vigente. Mesmo valor vigente = nada muda
 * (devolve a mesma lista); outra gravação no mesmo dia substitui a do dia.
 */
export function withBasePrice(precos: readonly ProductPriceEntry[] | null | undefined, valor: number, now = new Date()): ProductPriceEntry[] {
    const list = precos ?? []
    if (resolvePrice(list, { data: now }) === valor && currentEntry(list, ALL_UFS, now)) return [...list]
    const desde = brasiliaDayStart(brasiliaDay(now))
    const atual = currentEntry(list, ALL_UFS, now)
    return [
        ...list.filter((entry) => !(entry.uf === ALL_UFS && new Date(entry.vigenteDesde).getTime() === desde.getTime())),
        {
            uf: ALL_UFS,
            vigenteDesde: desde,
            valores: { ...(atual?.valores ?? {}), [BASE_CONDITION]: valor },
            importacaoId: null,
        },
    ]
}

export type PriceSituation = "vigente" | "agendado" | "anterior"

/** Situação de cada linha em `data`: a vigente de cada UF, as futuras (agendadas) e as que já passaram. */
export function priceSituation(precos: readonly ProductPriceEntry[], entry: ProductPriceEntry, data = new Date()): PriceSituation {
    if (new Date(entry.vigenteDesde).getTime() > data.getTime()) return "agendado"
    return currentEntry(precos, entry.uf, data) === entry ? "vigente" : "anterior"
}

/**
 * Grava uma linha (UF + dia de início): substitui a do mesmo dia ou entra no histórico. Condições
 * sem valor ficam de fora (sem preço nessa condição).
 */
export function withPriceEntry(precos: readonly ProductPriceEntry[] | null | undefined, entry: { uf: string; vigenteDesde: Date; valores: Record<string, number> }): ProductPriceEntry[] {
    const list = precos ?? []
    return [...list.filter((item) => !(item.uf === entry.uf && new Date(item.vigenteDesde).getTime() === entry.vigenteDesde.getTime())), { ...entry, importacaoId: null }]
}

const sameValues = (a: Record<string, number>, b: Record<string, number>) => Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([chave, valor]) => b[chave] === valor)

/**
 * Grava uma linha vinda de fora (API de entrada): se o preço que já vale na UF naquele dia é o mesmo,
 * nada muda — reenviar a mesma tabela todo dia não enche o histórico.
 */
export function withPriceRow(precos: readonly ProductPriceEntry[] | null | undefined, entry: { uf: string; vigenteDesde: Date; valores: Record<string, number> }): ProductPriceEntry[] {
    const atual = currentEntry(precos ?? [], entry.uf, entry.vigenteDesde)
    return atual && sameValues(atual.valores, entry.valores) ? [...(precos ?? [])] : withPriceEntry(precos, entry)
}

/** Total de uma condição: a parcela × parcelas quando o preço informado é a parcela. */
export function conditionTotal(valor: number, condicao: { parcelas: number; valorInformado: "parcela" | "total" }): number {
    return condicao.valorInformado === "parcela" ? Math.round(valor * condicao.parcelas * 100) / 100 : valor
}

export interface UfPriceSummary {
    uf: string
    /** Preço base (à vista) que vale hoje na UF (cai para "Todas as UFs"); `null` = sem preço. */
    valor: number | null
    /** A UF tem preço próprio valendo hoje (senão vale o de "Todas as UFs"). */
    propria: boolean
    /** Próxima mudança do preço que vale na UF (agendado da UF ou de "Todas as UFs" que a alcança). */
    proximo: { vigenteDesde: Date; valor: number | null } | null
}

/**
 * Resumo do preço base de uma UF para a lista de produtos: o de hoje e a próxima mudança. A próxima
 * é a primeira data futura (da UF ou de "Todas as UFs") em que o preço que vale na UF muda — um
 * agendado de "Todas as UFs" não conta para uma UF que tem preço próprio.
 */
export function ufPriceSummary(precos: readonly ProductPriceEntry[] | null | undefined, uf = ALL_UFS, now = new Date()): UfPriceSummary {
    const list = precos ?? []
    const valor = resolvePrice(list, { uf, data: now })
    const dates = [...new Set(list.filter((entry) => (entry.uf === uf || entry.uf === ALL_UFS) && new Date(entry.vigenteDesde).getTime() > now.getTime()).map((entry) => new Date(entry.vigenteDesde).getTime()))].sort((a, b) => a - b)
    let proximo: UfPriceSummary["proximo"] = null
    for (const time of dates) {
        const next = resolvePrice(list, { uf, data: new Date(time) })
        if (next !== valor) {
            proximo = { vigenteDesde: new Date(time), valor: next }
            break
        }
    }
    return { uf, valor, propria: uf === ALL_UFS ? valor !== null : currentEntry(list, uf, now) !== null, proximo }
}
