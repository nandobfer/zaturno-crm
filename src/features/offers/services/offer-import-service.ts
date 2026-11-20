import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Branch } from "@/lib/db/models/Branch"
import { Offer, type IOffer } from "@/lib/db/models/Offer"
import { Product } from "@/lib/db/models/Product"
import { recordAudit } from "@/lib/audit/record"
import type { CompanyContext } from "@/lib/auth/context"
import { loggerFor } from "@/lib/logger"
import { countTotals, type ImportExecutionResult, type ImportValidationResult, type RawImportRow, type ValidatedImportRow } from "@/features/spreadsheet-import/types"
import { PaymentCondition } from "@/lib/db/models/PaymentCondition"
import { buildTemplateWorkbook, cellText, normalizeHeader, parseSheetDate, parseSheetNumber, type TemplateColumn } from "@/features/spreadsheet-import/utils/spreadsheet"
import { normalizeSearch } from "@/features/clients/utils/search"
import { prepareOffers, upsertOffers, type OfferCandidate, type OfferWrite } from "@/features/data-sources/engine/offers"
import { publishCatalogEvent } from "@/features/products/services/catalog-events"
import { ALL_UFS, BASE_CONDITION } from "@/features/products/pricing"
import { brasiliaDay, brasiliaDayEnd, brasiliaDayStart, OFFERS_EVENT, type DiscountType } from "../constants"
import { itemLines, sameLine, ufLabel, type OfferLine } from "../lines"
import { restrictedBranches } from "./offer-rules"

/**
 * Carga de ofertas por planilha, mesmo fluxo da importação de clientes. Uma linha por PRODUTO da
 * oferta; as colunas da oferta se repetem. Os produtos vêm pelo SKU (já cadastrados) com o desconto
 * de cada um. A gravação é a do motor de ofertas (`prepareOffers` + `upsertOffers`, os mesmos da API
 * de entrada): reimportar pelo código atualiza e substitui a lista de produtos. Produto
 * inexistente/inativo ou desconto inválido recusam só a linha (#256); sobreposição e campanha em
 * andamento recusam a oferta inteira. "Vigência fim" vazia = vigência indeterminada.
 */

export const OFFER_TEMPLATE_COLUMNS: TemplateColumn[] = [
    { header: "Código oferta", example: "OF-2026-10", width: 16 },
    { header: "Nome", example: "Mês do Caminhoneiro", width: 28 },
    {
        header: "Descrição",
        example: "Condição especial para a linha de carga",
        width: 36,
    },
    { header: "Ativa", example: "Sim", width: 8 },
    { header: "Vigência início", example: "01/10/2026", width: 16 },
    { header: "Vigência fim", example: "31/10/2026", width: 16 },
    { header: "Filiais", example: "todas", width: 20 },
    {
        header: "Texto de apresentação",
        example: "Olá! Temos uma condição especial para você...",
        width: 48,
    },
    { header: "SKU", example: "443664", width: 16 },
    { header: "UF", example: "TODAS", width: 8 },
    { header: "Tipo de desconto", example: "%", width: 18 },
    { header: "Desconto", example: "8", width: 12 },
]

const TEMPLATE_NOTES = [
    "Uma linha por produto e UF da oferta. As colunas da oferta (código, nome, vigência, filiais...) se repetem em todas as linhas dela.",
    'UF: a sigla (PR, SP...) para o preço só daquela UF, ou vazio/"TODAS" para todas as UFs da oferta. Na venda pela UF vale a linha dela; sem ela, a de TODAS; sem nenhuma, o produto não está na oferta lá.',
    'Tipo de desconto e Desconto valem para o à vista: "%", "R$" (desconto em reais) ou "Preço promocional". Em branco: o à vista da tabela.',
    "Colunas das condições de pagamento (2X, 3X...): o valor final na oferta, no mesmo sentido da condição (valor da parcela ou total). Em branco: o da tabela.",
    "Cada linha precisa do desconto do à vista ou do valor de alguma condição. Os valores não podem passar dos da tabela da UF em nenhum dia da vigência.",
    "Reimportar pelo mesmo código substitui os produtos e as UFs da oferta.",
]

/** Condições ativas da empresa além da base, na ordem da tela (leitura pura). */
async function offerConditions(companyId: string): Promise<Array<{ chave: string; rotulo: string }>> {
    await dbConnect()
    return (await PaymentCondition.find({ companyId, arquivadoEm: null, chave: { $ne: BASE_CONDITION } })
        .sort({ ordem: 1 })
        .select("chave rotulo")
        .lean()) as Array<{ chave: string; rotulo: string }>
}

/** "%", "R$" ou "Preço promocional" (e variações sem acento). */
const DISCOUNT_BY_LABEL: Record<string, DiscountType> = {
    "%": "percentual",
    percentual: "percentual",
    porcentagem: "percentual",
    r$: "valor",
    valor: "valor",
    "preco promocional": "preco_fixo",
    "preco fixo": "preco_fixo",
    promocional: "preco_fixo",
}

export interface OfferImportRowData {
    codigo: string
    nome: string
    descricao: string
    ativa: boolean
    inicio: string | null
    /** `null` = vigência indeterminada (coluna vazia). */
    fim: string | null
    /** Coluna "Vigência fim" preenchida mas ilegível. */
    fimInvalido: boolean
    filiais: "todas" | string[]
    sku: string
    /** `"*"` = Todas as UFs (coluna vazia ou "TODAS"); `null` = UF ilegível. */
    uf: string | null
    descontoTipo: DiscountType | null
    descontoValor: number | null
    /** Células das colunas de tipo e valor do desconto (para separar "em branco" de "inválido"). */
    descontoInformado: boolean
    /** Valor final de cada condição preenchida (chave → valor); `NaN` = valor ilegível. */
    condicoes: Record<string, number>
    /** Nome de cada condição da linha (para a prévia). */
    condicoesRotulo: Record<string, string>
}

interface ResolvedRow extends ValidatedImportRow<OfferImportRowData> {
    filialIds?: "todas" | string[]
}

const falsy = (value: string) => /^(n|nao|não|0|false|falso|inativa)$/i.test(value.trim())

export async function offerImportTemplate(companyId: string): Promise<Uint8Array> {
    const conditions = await offerConditions(companyId)
    return buildTemplateWorkbook([...OFFER_TEMPLATE_COLUMNS, ...conditions.map((condition) => ({ header: condition.rotulo, width: Math.max(10, condition.rotulo.length + 2) }))], "Ofertas", TEMPLATE_NOTES)
}

/** UF da coluna: vazia ou "TODAS" = Todas as UFs; senão a sigla (duas letras). */
function readUf(value: string): string | null {
    const text = normalizeSearch(value)
    if (!text || text === "todas" || text === "todas as ufs" || text === "*") return ALL_UFS
    return /^[a-z]{2}$/.test(text) ? text.toUpperCase() : null
}

function readRow(row: RawImportRow, conditions: ReadonlyArray<{ chave: string; rotulo: string }>): OfferImportRowData {
    const filiaisRaw = cellText(row, "filiais")
    const inicio = parseSheetDate(row.vigencia_inicio ?? null)
    const fim = parseSheetDate(row.vigencia_fim ?? null)
    const condicoes: Record<string, number> = {}
    const condicoesRotulo: Record<string, string> = {}
    for (const condition of conditions) {
        const key = [normalizeHeader(condition.rotulo), normalizeHeader(condition.chave)].find((candidate) => candidate in row && cellText(row, candidate) !== "")
        if (!key) continue
        const valor = parseSheetNumber(row[key] ?? null)
        condicoes[condition.chave] = valor ?? Number.NaN
        condicoesRotulo[condition.chave] = condition.rotulo
    }
    return {
        codigo: cellText(row, "codigo_oferta"),
        nome: cellText(row, "nome"),
        descricao: cellText(row, "descricao"),
        ativa: !falsy(cellText(row, "ativa")),
        inicio: inicio ? brasiliaDay(inicio) : null,
        fim: fim ? brasiliaDay(fim) : null,
        fimInvalido: !fim && Boolean(cellText(row, "vigencia_fim")),
        filiais:
            !filiaisRaw || normalizeSearch(filiaisRaw) === "todas"
                ? "todas"
                : filiaisRaw
                      .split(/[,;]/)
                      .map((code) => code.trim().toUpperCase())
                      .filter(Boolean),
        sku: cellText(row, "sku").toUpperCase(),
        uf: readUf(cellText(row, "uf")),
        descontoTipo: DISCOUNT_BY_LABEL[normalizeSearch(cellText(row, "tipo_de_desconto"))] ?? null,
        descontoValor: parseSheetNumber(row.desconto ?? null),
        descontoInformado: Boolean(cellText(row, "tipo_de_desconto") || cellText(row, "desconto")),
        condicoes,
        condicoesRotulo,
    }
}

const headerSignature = (d: OfferImportRowData) => JSON.stringify([d.nome, d.ativa, d.inicio, d.fim, d.filiais === "todas" ? "todas" : [...d.filiais].sort()])

/** Linha de preço da linha da planilha (já validada). */
const rowLine = (d: OfferImportRowData): OfferLine => ({
    uf: d.uf ?? ALL_UFS,
    desconto: d.descontoInformado ? { tipo: d.descontoTipo!, valor: d.descontoValor! } : null,
    condicoes: { ...d.condicoes },
})

/** Validação linha a linha (formato, filiais, escopo, repetições). */
async function validateLines(ctx: CompanyContext, rows: RawImportRow[]): Promise<ResolvedRow[]> {
    await dbConnect()
    const [branches, allowed, conditions] = await Promise.all([Branch.find({ companyId: ctx.companyId, ativa: true }).select("_id codigo").lean(), restrictedBranches(ctx), offerConditions(ctx.companyId)])
    const byCode = new Map(branches.map((branch) => [branch.codigo, String(branch._id)]))
    const codes = [...new Set(rows.map((row) => cellText(row, "codigo_oferta")).filter(Boolean))]
    const existing = new Set(
        (
            await Offer.find({ companyId: ctx.companyId, codigo: { $in: codes } })
                .select("codigo")
                .lean()
        ).map((offer) => offer.codigo),
    )

    const signatures = new Map<string, string>()
    const seenItems = new Set<string>()
    return rows.map((raw, index): ResolvedRow => {
        const dados = readRow(raw, conditions)
        const linha = index + 2
        const erro = (motivo: string): ResolvedRow => ({
            linha,
            status: "erro",
            motivo,
            dados,
        })

        if (!dados.codigo) return erro("Código da oferta obrigatório")
        if (dados.nome.length < 2) return erro("Nome da oferta obrigatório")
        if (!dados.inicio || dados.fimInvalido) return erro("Vigência inválida: use dd/mm/aaaa (fim vazio = indeterminada)")
        if (dados.fim && dados.inicio > dados.fim) return erro("Vigência: o início é depois do fim")
        let filialIds: "todas" | string[] = "todas"
        if (dados.filiais !== "todas") {
            const missing = dados.filiais.filter((code) => !byCode.has(code))
            if (missing.length) return erro(`Filial inexistente ou inativa: ${missing.join(", ")}`)
            filialIds = dados.filiais.map((code) => byCode.get(code)!)
        }
        if (allowed && (filialIds === "todas" || filialIds.some((id) => !allowed.has(id)))) return erro("Filiais fora do seu escopo")
        if (!dados.sku) return erro("SKU do produto obrigatório")
        if (!dados.uf) return erro('UF inválida: use a sigla (PR, SP...) ou "TODAS"')
        if (dados.descontoInformado) {
            if (!dados.descontoTipo) return erro('Tipo de desconto inválido: use "%", "R$" ou "Preço promocional"')
            if (dados.descontoValor === null || dados.descontoValor < 0) return erro("Desconto inválido")
        }
        for (const [chave, valor] of Object.entries(dados.condicoes)) {
            if (Number.isNaN(valor)) return erro(`Valor inválido em ${dados.condicoesRotulo[chave]}`)
            if (valor <= 0) return erro(`${dados.condicoesRotulo[chave]}: informe um valor maior que R$ 0,00`)
        }
        if (!dados.descontoInformado && Object.keys(dados.condicoes).length === 0) return erro("Informe o desconto do à vista ou o valor de alguma condição")

        const signature = headerSignature(dados)
        const previous = signatures.get(dados.codigo)
        if (previous && previous !== signature) return erro("Oferta repetida na planilha com dados diferentes")
        const itemKey = `${dados.codigo}|${dados.sku}|${dados.uf}`
        if (seenItems.has(itemKey)) return erro(dados.uf === ALL_UFS ? "Produto repetido na mesma oferta" : `Produto repetido na mesma oferta e UF (${dados.uf})`)
        signatures.set(dados.codigo, signature)
        seenItems.add(itemKey)
        return {
            linha,
            status: existing.has(dados.codigo) ? "atualizacao" : "nova",
            dados,
            filialIds,
        }
    })
}

type StoredOffer = Pick<IOffer, "codigo" | "nome" | "descricao" | "ativa" | "vigencia" | "filiais" | "itens">

const timeOf = (value: Date | null | undefined) => (value ? new Date(value).getTime() : null)
const branchKey = (filiais: "todas" | ReadonlyArray<unknown>) => (filiais === "todas" ? "todas" : filiais.map(String).sort().join(","))

/** Os dados da oferta (tudo menos os produtos) mudam em relação à gravada? */
function headerChanged(stored: StoredOffer, write: OfferWrite): boolean {
    return (
        stored.nome !== write.nome ||
        (stored.descricao ?? "") !== write.descricao ||
        stored.ativa !== write.ativa ||
        timeOf(stored.vigencia?.inicio) !== timeOf(write.inicio) ||
        timeOf(stored.vigencia?.fim) !== timeOf(write.fim) ||
        branchKey(stored.filiais) !== branchKey(write.filiais)
    )
}

/**
 * Regras do motor (`prepareOffers` no modo `skip`): produto não cadastrado, inativo ou com desconto
 * inválido vira erro só da sua linha; oferta travada por campanha e sobreposição recusam a oferta
 * inteira. Cada linha válida é comparada com a oferta gravada (nova, atualização ou sem alteração),
 * e os produtos que saem da oferta aparecem como aviso. `writes` traz só as ofertas que mudam.
 */
async function validateRows(ctx: CompanyContext, rows: RawImportRow[]): Promise<{ rows: ResolvedRow[]; writes: OfferWrite[] }> {
    const lines = await validateLines(ctx, rows)
    const groups = new Map<string, ResolvedRow[]>()
    for (const row of lines) if (row.status !== "erro") groups.set(row.dados.codigo, [...(groups.get(row.dados.codigo) ?? []), row])
    const candidates: OfferCandidate[] = [...groups.entries()].map(([codigo, group]) => {
        const head = group[0]!
        return {
            codigo,
            nome: head.dados.nome,
            descricao: head.dados.descricao,
            ativa: head.dados.ativa,
            inicio: brasiliaDayStart(head.dados.inicio!),
            fim: head.dados.fim ? brasiliaDayEnd(head.dados.fim) : null,
            filiais: head.filialIds === "todas" ? "todas" : (head.filialIds ?? []).map((id) => new Types.ObjectId(id)),
            // Uma linha da planilha por produto e UF: as do mesmo SKU viram as linhas de preço dele.
            itens: [...new Set(group.map((row) => row.dados.sku))].map((sku) => ({
                sku,
                linhas: group.filter((row) => row.dados.sku === sku).map((row) => rowLine(row.dados)),
            })),
        }
    })
    const prepared = await prepareOffers(ctx.companyId, candidates, { itemErrors: "skip" })
    const stored = new Map(
        (
            (await Offer.find({ companyId: ctx.companyId, codigo: { $in: [...groups.keys()] } })
                .select("codigo nome descricao ativa vigencia filiais itens")
                .lean()) as StoredOffer[]
        ).map((offer) => [offer.codigo, offer]),
    )

    const result = new Map<ResolvedRow, Pick<ResolvedRow, "status" | "motivo" | "aviso">>()
    const removals: Array<{ row: ResolvedRow; productIds: string[]; ufs: string[] }> = []
    const writes: OfferWrite[] = []
    prepared.forEach((entry, position) => {
        const group = groups.get(candidates[position]!.codigo) ?? []
        // Erro do produto (todas as UFs dele) ou só da linha da UF.
        const itemErrors = new Map(entry.itemErrors.map((error) => [`${error.sku}|${error.uf ?? ""}`, error.motivo]))
        const valid = group.filter((row) => {
            const motivo = itemErrors.get(`${row.dados.sku}|`) ?? itemErrors.get(`${row.dados.sku}|${row.dados.uf}`)
            if (motivo) result.set(row, { status: "erro", motivo })
            return !motivo
        })
        if (!entry.ok) {
            for (const row of valid) result.set(row, { status: "erro", motivo: `Oferta recusada: ${entry.motivo}` })
            return
        }
        const current = stored.get(entry.write.codigo)
        const before = new Map((current?.itens ?? []).map((item) => [String(item.productId), itemLines(item)]))
        const kept = new Set(entry.write.itens.map((item) => String(item.productId)))
        const removed = (current?.itens ?? []).map((item) => String(item.productId)).filter((id) => !kept.has(id))
        // Mudança nos dados da oferta, produto que sai ou UF que sai de um produto mudam a oferta inteira.
        const ufRemoved = entry.write.itens.flatMap((item) =>
            (before.get(String(item.productId)) ?? []).filter((line) => !item.linhas.some((other) => other.uf === line.uf)).map((line) => `${item.sku} em ${ufLabel(line.uf)}`),
        )
        const offerChanged = current ? headerChanged(current, entry.write) || removed.length > 0 || ufRemoved.length > 0 : true
        const itemBySku = new Map(entry.write.itens.map((item) => [item.sku, item]))
        for (const row of valid) {
            const item = itemBySku.get(row.dados.sku)
            const previous = item ? before.get(String(item.productId))?.find((line) => line.uf === row.dados.uf) : undefined
            const line = item?.linhas.find((candidate) => candidate.uf === row.dados.uf)
            const status = !previous ? "nova" : offerChanged || !sameLine(previous, line) ? "atualizacao" : "sem_alteracao"
            result.set(row, { status })
        }
        if (valid.some((row) => result.get(row)?.status !== "sem_alteracao")) writes.push(entry.write)
        if ((removed.length || ufRemoved.length) && valid[0]) removals.push({ row: valid[0], productIds: removed, ufs: ufRemoved })
    })

    if (removals.length) {
        const ids = [...new Set(removals.flatMap((removal) => removal.productIds))]
        const names = new Map(
            (
                (await Product.find({ companyId: ctx.companyId, _id: { $in: ids.map((id) => new Types.ObjectId(id)) } })
                    .select("sku nome")
                    .lean()) as Array<{ _id: Types.ObjectId; sku: string; nome: string }>
            ).map((product) => [String(product._id), `${product.sku} · ${product.nome}`]),
        )
        for (const { row, productIds, ufs } of removals) {
            const outcome = result.get(row)!
            const saem = [...productIds.map((id) => names.get(id) ?? "produto fora do cadastro"), ...ufs]
            result.set(row, { ...outcome, aviso: `Sai da oferta: ${saem.join(", ")}` })
        }
    }

    return { rows: lines.map((row) => ({ ...row, ...result.get(row) })), writes }
}

export async function validateOfferImport(ctx: CompanyContext, rows: RawImportRow[]): Promise<ImportValidationResult<OfferImportRowData>> {
    const { rows: resolved } = await validateRows(ctx, rows)
    const output = resolved.map(({ linha, status, motivo, aviso, dados }) => ({
        linha,
        status,
        ...(motivo ? { motivo } : {}),
        ...(aviso ? { aviso } : {}),
        dados,
    }))
    return { rows: output, totais: countTotals(output) }
}

export async function importOffers(ctx: CompanyContext, rows: RawImportRow[], arquivoNome?: string): Promise<ImportExecutionResult> {
    const { rows: resolved, writes } = await validateRows(ctx, rows)
    await upsertOffers(ctx.companyId, writes, ctx.auth.authId, new Date())

    // "Sem alteração" é reenviada (a oferta substitui a lista de produtos), mas não conta como mudança.
    const semAlteracao = resolved.filter((row) => row.status === "sem_alteracao").length
    const result: ImportExecutionResult = {
        criadas: resolved.filter((row) => row.status === "nova").length,
        atualizadas: resolved.filter((row) => row.status === "atualizacao").length,
        recusadas: resolved.filter((row) => row.status === "erro").length,
        erros: resolved
            .filter((row) => row.status === "erro")
            .map((row) => ({
                linha: row.linha,
                motivo: row.motivo ?? "Linha inválida",
            })),
    }
    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: "ImportacaoOfertas",
        entidadeId: arquivoNome ?? "planilha",
        acao: "IMPORTAR",
        depois: {
            arquivoNome: arquivoNome ?? null,
            ofertas: writes.length,
            criadas: result.criadas,
            atualizadas: result.atualizadas,
            semAlteracao,
            recusadas: result.recusadas,
        },
    })
    if (writes.length)
        await publishCatalogEvent(ctx.companyId, OFFERS_EVENT, {
            origem: "planilha",
        })
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ ofertas: writes.length, recusadas: result.recusadas }, "[offers] Carga de ofertas concluída")
    return result
}
