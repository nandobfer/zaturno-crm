import { ALL_UFS, resolvePrice, type BasePriceRow, type ProductPriceEntry } from "@/features/products/pricing"
import { brasiliaDay, discountError, finalPrice, type Discount } from "./constants"
import { lineFor, ufLabel, type OfferLine } from "./lines"

export type { OfferLine }

/**
 * Preço da oferta por UF ao longo da vigência (ADR 0004, fase 7). Puro: a mesma regra no servidor
 * (validação) e na tela (card, editor e diálogos da oferta).
 *
 * - A venda ainda não existe na oferta: o preço vale nas UFs das filiais da oferta ("todas" = UFs
 *   das filiais ativas); empresa sem filiais usa só "Todas as UFs".
 * - Em cada UF vale o preço base da UF ou, sem linha própria, o de "Todas as UFs"; linha própria sem
 *   a condição base = sem preço na UF.
 * - Data de referência: o dia em que a oferta começa ou hoje, se já começou. Preços agendados
 *   dentro da vigência viram **mudanças** (aviso "Preço muda em dd/MM").
 * - O desconto em R$ e o preço promocional valem contra o MENOR preço dessas UFs em TODO o período,
 *   para a oferta nunca ficar inválida no meio da vigência.
 */

export type { BasePriceRow }

/** Vigência em dias `yyyy-MM-dd` (Brasília); `fim: null` = indeterminada. */
export interface OfferPeriod {
    inicio: string
    fim: string | null
}

export interface UfPricePoint {
    desde: string
    precoCheio: number | null
    preco: number | null
}

export interface UfOfferPrice {
    uf: string
    /** A UF tem preço próprio no período (senão usa o de "Todas as UFs"). */
    propria: boolean
    /** Preço no dia de referência; `null` = sem preço nesse dia. */
    precoCheio: number | null
    preco: number | null
    /** Mudanças agendadas dentro da vigência, em ordem. */
    mudancas: UfPricePoint[]
}

/** Vigência do formulário (`indeterminada` ou sem fim = `fim: null`). */
export const periodFromForm = (vigencia: { inicio: string; fim: string; indeterminada: boolean }): OfferPeriod => ({
    inicio: vigencia.inicio,
    fim: vigencia.indeterminada || !vigencia.fim ? null : vigencia.fim,
})

/** Vigência gravada (datas) em dias de Brasília. */
export const periodFromDates = (vigencia: { inicio: Date | string; fim: Date | string | null }): OfferPeriod => ({
    inicio: brasiliaDay(vigencia.inicio),
    fim: vigencia.fim ? brasiliaDay(vigencia.fim) : null,
})

export const todayBrasilia = () => brasiliaDay(new Date())

/** O dia em que a oferta começa ou hoje, se já começou. */
export const referenceDay = (periodo: OfferPeriod, today: string) => (periodo.inicio > today ? periodo.inicio : today)

function rowAt(rows: readonly BasePriceRow[], uf: string, day: string): BasePriceRow | null {
    let best: BasePriceRow | null = null
    for (const row of rows) if (row.uf === uf && row.desde <= day && (!best || row.desde > best.desde)) best = row
    return best
}

/** Preço base que vale na UF no dia: o da própria UF ou, sem linha própria, o de "Todas as UFs". */
export function priceInUf(rows: readonly BasePriceRow[], uf: string, day: string): number | null {
    const own = rowAt(rows, uf, day)
    if (own) return own.valor
    return uf === ALL_UFS ? null : (rowAt(rows, ALL_UFS, day)?.valor ?? null)
}

/** `desconto: null` = preço cheio (linha da oferta sem desconto no à vista). */
const final = (precoCheio: number | null, desconto: Discount | null) => (precoCheio === null ? null : desconto ? finalPrice(precoCheio, desconto) : precoCheio)

/**
 * Preço cheio e final em cada UF da oferta no dia de referência e as mudanças dentro da vigência,
 * do menor para o maior (UF sem preço em todo o período fica de fora), com um só desconto. Também
 * serve à linha do tempo de uma condição (`desconto: null`: o valor da tabela).
 */
export function discountUfPrices(rows: readonly BasePriceRow[], ufs: readonly string[], desconto: Discount | null, periodo: OfferPeriod, today: string): UfOfferPrice[] {
    const ref = referenceDay(periodo, today)
    const inPeriod = (day: string) => day > ref && (periodo.fim === null || day <= periodo.fim)
    const list = ufs.length > 0 ? [...new Set(ufs)] : [ALL_UFS]
    return list
        .flatMap((uf): UfOfferPrice[] => {
            const relevant = rows.filter((row) => row.uf === uf || row.uf === ALL_UFS)
            const precoCheio = priceInUf(rows, uf, ref)
            const mudancas: UfPricePoint[] = []
            let last = precoCheio
            for (const day of [...new Set(relevant.map((row) => row.desde).filter(inPeriod))].sort()) {
                const valor = priceInUf(rows, uf, day)
                if (valor === last) continue
                mudancas.push({ desde: day, precoCheio: valor, preco: final(valor, desconto) })
                last = valor
            }
            if (precoCheio === null && mudancas.every((point) => point.precoCheio === null)) return []
            const propria = uf !== ALL_UFS && (rowAt(rows, uf, ref) !== null || rows.some((row) => row.uf === uf && inPeriod(row.desde)))
            return [{ uf, propria, precoCheio, preco: final(precoCheio, desconto), mudancas }]
        })
        .sort((a, b) => (a.precoCheio ?? Infinity) - (b.precoCheio ?? Infinity) || a.uf.localeCompare(b.uf))
}

/**
 * Desconto do à vista da linha como fração (0,1 = 10%), para levar às parcelas (#267): % é o próprio;
 * em R$ e no preço promocional, o equivalente na UF de menor preço da tabela. `null` = sem desconto.
 */
export function cashDiscountRate(rows: readonly BasePriceRow[], ufs: readonly string[], desconto: Discount | null, periodo: OfferPeriod, today: string): number | null {
    if (!desconto || Number.isNaN(desconto.valor)) return null
    if (desconto.tipo === "percentual") return desconto.valor > 0 && desconto.valor < 100 ? desconto.valor / 100 : null
    const lowest = discountUfPrices(rows, ufs, desconto, periodo, today)[0]
    if (!lowest || !lowest.precoCheio || lowest.preco === null || Number.isNaN(lowest.preco)) return null
    const rate = 1 - lowest.preco / lowest.precoCheio
    return rate > 0 && rate < 1 ? rate : null
}

const sortUfPrices = (prices: UfOfferPrice[]) => prices.sort((a, b) => (a.precoCheio ?? Infinity) - (b.precoCheio ?? Infinity) || a.uf.localeCompare(b.uf))

/**
 * Preço do à vista em cada UF da oferta pelas linhas do produto (#267): em cada UF vale a linha dela
 * ou a de "Todas as UFs"; UF sem nenhuma das duas fica de fora (o produto não está na oferta lá).
 */
export function offerUfPrices(rows: readonly BasePriceRow[], ufs: readonly string[], linhas: readonly OfferLine[], periodo: OfferPeriod, today: string): UfOfferPrice[] {
    const list = ufs.length > 0 ? [...new Set(ufs)] : [ALL_UFS]
    return sortUfPrices(
        list.flatMap((uf) => {
            const line = lineFor(linhas, uf)
            return line ? discountUfPrices(rows, [uf], line.desconto, periodo, today) : []
        }),
    )
}

const brl = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
const dayMonth = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`

interface PricePoint {
    uf: string
    desde: string
    precoCheio: number
}

/** Preço da tabela em cada UF no dia de referência e em cada mudança da vigência. */
function periodPoints(rows: readonly BasePriceRow[], ufs: readonly string[], periodo: OfferPeriod, today: string): PricePoint[] {
    const ref = referenceDay(periodo, today)
    return discountUfPrices(rows, ufs, null, periodo, today).flatMap((price) =>
        [{ uf: price.uf, desde: ref, precoCheio: price.precoCheio }, ...price.mudancas.map((point) => ({ uf: price.uf, desde: point.desde, precoCheio: point.precoCheio }))].filter((point): point is PricePoint => point.precoCheio !== null),
    )
}

const lowestPoint = (points: PricePoint[]) => points.reduce((min, point) => (point.precoCheio < min.precoCheio ? point : min))

/** " em PR a partir de 01/11" (vazio quando é Todas as UFs no dia de referência). */
function whereWhen(point: PricePoint, ref: string) {
    return `${point.uf === ALL_UFS ? "" : ` em ${point.uf}`}${point.desde === ref ? "" : ` a partir de ${dayMonth(point.desde)}`}`
}

/**
 * Desconto incoerente com o menor preço das UFs da oferta em todo o período (ou produto sem preço
 * nelas), ou `null`. A mensagem diz a UF e, quando o menor é agendado, a partir de quando.
 */
export function offerDiscountError(rows: readonly BasePriceRow[], ufs: readonly string[], desconto: Discount, periodo: OfferPeriod, today: string): string | null {
    const ref = referenceDay(periodo, today)
    const points = periodPoints(rows, ufs, periodo, today)
    if (points.length === 0) return "O produto não tem preço nas UFs das filiais da oferta"
    const lowest = lowestPoint(points)
    const error = discountError(lowest.precoCheio, desconto)
    if (!error || desconto.tipo === "percentual") return error
    const where = whereWhen(lowest, ref)
    if (!where) return error
    return `${error}${where} (${brl(lowest.precoCheio)}, o menor das UFs da oferta na vigência)`
}

/**
 * UFs em que a linha vale: a própria (se a oferta tem filial nela) ou, na de "Todas as UFs", as UFs da
 * oferta sem linha própria (empresa sem filiais: "Todas as UFs").
 */
export function lineUfs(linhas: readonly OfferLine[], line: OfferLine, ufs: readonly string[]): string[] {
    if (line.uf !== ALL_UFS) return ufs.includes(line.uf) ? [line.uf] : []
    if (ufs.length === 0) return [ALL_UFS]
    const own = new Set(linhas.map((other) => other.uf))
    return ufs.filter((uf) => !own.has(uf))
}

/** Tabelas das condições do produto (chave → linha do tempo) e o nome de cada condição, para as mensagens. */
export interface ConditionCheck {
    tabelas: Readonly<Record<string, readonly BasePriceRow[]>>
    rotulos: Readonly<Record<string, string>>
}

/**
 * Erro de cada linha do produto na oferta (na ordem das linhas; `null` = sem erro): UF sem filial na
 * oferta, linha vazia, desconto do à vista contra a tabela das UFs em que a linha vale e (com
 * `condicoes`) cada parcela contra a tabela da condição nessas UFs, sempre em toda a vigência.
 */
export function offerLineErrors(rows: readonly BasePriceRow[], ufs: readonly string[], linhas: readonly OfferLine[], periodo: OfferPeriod, today: string, condicoes?: ConditionCheck): Array<string | null> {
    const ref = referenceDay(periodo, today)
    return linhas.map((line) => {
        if (line.uf !== ALL_UFS && !ufs.includes(line.uf)) return "A oferta não tem filial nesta UF"
        const keys = Object.keys(line.condicoes)
        if (!line.desconto && keys.length === 0) return "Informe o desconto do à vista ou o valor de alguma condição"
        const covered = lineUfs(linhas, line, ufs)
        if (covered.length === 0) return null
        if (line.desconto) {
            const error = offerDiscountError(rows, covered, line.desconto, periodo, today)
            if (error) return error
        }
        for (const chave of keys) {
            const valor = line.condicoes[chave]!
            const rotulo = condicoes?.rotulos[chave] ?? chave
            if (!(valor > 0)) return `${rotulo}: informe um valor maior que R$ 0,00`
            if (!condicoes) continue
            const points = periodPoints(condicoes.tabelas[chave] ?? [], covered, periodo, today)
            if (points.length === 0) return `${rotulo}: o produto não tem preço nessa condição na tabela`
            const lowest = lowestPoint(points)
            if (valor > lowest.precoCheio) return `${rotulo}: o valor (${brl(valor)}) é maior que o da tabela${whereWhen(lowest, ref)} (${brl(lowest.precoCheio)})`
        }
        return null
    })
}

/**
 * Primeiro erro das linhas do produto, com a UF na frente quando há mais de uma linha ou a linha é de
 * uma UF ("PR: ..."); no caso simples (só "Todas as UFs") a mensagem fica como antes das linhas.
 */
export function offerItemError(rows: readonly BasePriceRow[], ufs: readonly string[], linhas: readonly OfferLine[], periodo: OfferPeriod, today: string, condicoes?: ConditionCheck): string | null {
    if (linhas.length === 0) return "Informe o desconto do produto na oferta"
    const errors = offerLineErrors(rows, ufs, linhas, periodo, today, condicoes)
    const index = errors.findIndex(Boolean)
    if (index < 0) return null
    const line = linhas[index]!
    return linhas.length > 1 || line.uf !== ALL_UFS ? `${ufLabel(line.uf)}: ${errors[index]}` : errors[index]!
}

/**
 * Mudanças que aparecem: só quando o preço FINAL muda (o preço promocional não muda com o cheio).
 * A validação continua olhando todas as mudanças do preço cheio (`mudancas`).
 */
export function visibleChanges(price: UfOfferPrice): UfPricePoint[] {
    const visible: UfPricePoint[] = []
    let last = price.preco
    for (const point of price.mudancas) {
        if (point.preco !== last) visible.push(point)
        last = point.preco
    }
    return visible
}

export interface UfPriceGroup {
    ufs: string[]
    /** Todas as UFs do grupo têm preço próprio (senão, sem nenhuma, é o grupo "Demais UFs"). */
    propria: boolean
    /** Alguma UF do grupo tem preço próprio. */
    algumaPropria: boolean
    /** Menor e maior preço cheio do grupo (diferem no preço promocional igual em UFs de preço diferente). */
    cheioMin: number | null
    cheioMax: number | null
    preco: number | null
    mudancas: UfPricePoint[]
}

/** UFs com o mesmo preço final e as mesmas mudanças visíveis agrupadas, para o detalhe. */
export function groupUfPrices(prices: readonly UfOfferPrice[]): UfPriceGroup[] {
    const groups = new Map<string, UfPriceGroup>()
    for (const price of prices) {
        const mudancas = visibleChanges(price)
        const key = JSON.stringify([price.preco, mudancas.map((point) => [point.desde, point.preco])])
        const group = groups.get(key)
        const cheio = price.precoCheio
        if (!group) {
            groups.set(key, { ufs: [price.uf], propria: price.propria, algumaPropria: price.propria, cheioMin: cheio, cheioMax: cheio, preco: price.preco, mudancas })
            continue
        }
        group.ufs.push(price.uf)
        group.propria &&= price.propria
        group.algumaPropria ||= price.propria
        if (cheio !== null) {
            group.cheioMin = group.cheioMin === null ? cheio : Math.min(group.cheioMin, cheio)
            group.cheioMax = group.cheioMax === null ? cheio : Math.max(group.cheioMax, cheio)
        }
    }
    return [...groups.values()]
}

/** Primeira mudança VISÍVEL de preço dentro da vigência (selo "Preço muda em dd/MM"), ou `null`. */
export function firstChange(prices: readonly UfOfferPrice[]): string | null {
    const days = prices.flatMap((price) => visibleChanges(price).map((point) => point.desde)).sort()
    return days[0] ?? null
}

/** Dados do produto que a tela tem para conferir as linhas (tabela do à vista e das condições). */
export interface LineCheckProduct {
    precosBase: readonly BasePriceRow[]
    precosCondicoes?: Readonly<Record<string, readonly BasePriceRow[]>>
}

const hasNaN = (linhas: readonly OfferLine[]) => linhas.some((line) => (line.desconto && Number.isNaN(line.desconto.valor)) || Object.values(line.condicoes).some((valor) => Number.isNaN(valor)))

/**
 * Erros das linhas de cada item da oferta (as mesmas regras do servidor), pelo índice do item e da
 * linha: a tela não salva enquanto houver algum (preço final R$ 0,00 inclusive, #54). Item sem os
 * dados do produto carregados fica de fora (o servidor confere).
 */
export function offerItemErrors(
    itens: ReadonlyArray<{ productId: string; linhas: readonly OfferLine[] }>,
    products: Readonly<Record<string, LineCheckProduct | undefined>>,
    ufs: readonly string[],
    periodo: OfferPeriod,
    today: string,
    rotulos: Readonly<Record<string, string>> = {},
): Map<number, Array<string | null>> {
    const errors = new Map<number, Array<string | null>>()
    itens.forEach((item, index) => {
        const product = products[item.productId]
        if (!product || hasNaN(item.linhas)) return
        const lineErrors = offerLineErrors(product.precosBase, ufs, item.linhas, periodo, today, { tabelas: product.precosCondicoes ?? {}, rotulos })
        if (lineErrors.some(Boolean)) errors.set(index, lineErrors)
    })
    return errors
}

/** Item que a campanha pode divulgar: preço final maior que zero em alguma UF (#54). */
export function hasSellableFinalPrice(rows: readonly BasePriceRow[], ufs: readonly string[], linhas: readonly OfferLine[], periodo: OfferPeriod, today: string): boolean {
    return offerUfPrices(rows, ufs, linhas, periodo, today).some((price) => price.preco !== null && price.preco > 0)
}

/** Itens da oferta que a campanha pode divulgar (#54): oferta sem nenhum não inicia campanha (#132). */
export function sellableOfferItems<T extends { precosBase: readonly BasePriceRow[]; linhas: readonly OfferLine[] }>(itens: readonly T[], ufs: readonly string[], periodo: OfferPeriod, today: string): T[] {
    return itens.filter((item) => hasSellableFinalPrice(item.precosBase, ufs, item.linhas, periodo, today))
}

/**
 * Valor de cada condição além da base na venda pela UF (#267): o da linha da oferta ou, em branco
 * (ou sem linha), o da tabela da UF; condição sem valor nenhum fica de fora.
 */
export function conditionValues(precos: readonly ProductPriceEntry[] | null | undefined, uf: string, chaves: readonly string[], line: OfferLine | null, data = new Date()): Record<string, { valor: number; oferta: boolean }> {
    const out: Record<string, { valor: number; oferta: boolean }> = {}
    for (const chave of chaves) {
        const offered = line?.condicoes[chave]
        if (typeof offered === "number" && offered > 0) {
            out[chave] = { valor: offered, oferta: true }
            continue
        }
        const tabela = resolvePrice(precos, { uf, condicao: chave, data })
        if (typeof tabela === "number" && tabela > 0) out[chave] = { valor: tabela, oferta: false }
    }
    return out
}
