import { Types, type AnyBulkWriteOperation } from "mongoose"
import { Branch } from "@/lib/db/models/Branch"
import { Campaign } from "@/lib/db/models/Campaign"
import { Offer, type IOffer } from "@/lib/db/models/Offer"
import { Product, type IProduct } from "@/lib/db/models/Product"
import { SYSTEM_USER } from "@/lib/db/plugins/audit.plugin"
import { recordAudit } from "@/lib/audit/record"
import { loggerFor } from "@/lib/logger"
import { OFFER_LOCKING_CAMPAIGN_STATUSES, OFFERS_EVENT } from "@/features/offers/constants"
import { linesFromDiscount, storedLines, ufLabel, type OfferLine } from "@/features/offers/lines"
import { offerLineErrors, periodFromDates, todayBrasilia } from "@/features/offers/pricing"
import { branchDirectory, offerUfList } from "@/features/offers/services/offer-dto"
import { activeConditionLabels, findOverlaps, overlapMessage, unknownCondition } from "@/features/offers/services/offer-rules"
import { publishCatalogEvent } from "@/features/products/services/catalog-events"
import { externalOfferSchema } from "../schemas"
import { markSyncSuccess, type SourceRef } from "../services/data-source-service"
import type { EntityApplyResult } from "./result"
import { ignoreTracker, itemCode } from "./result"
import { ALL_UFS, basePriceTimeline, conditionTimelines } from "@/features/products/pricing"

/**
 * Motor de ofertas (ADR 0001): grava ofertas do formato do CRM, venham da API de entrada ou da
 * planilha. Upsert pelo `codigo` na empresa; os produtos vêm pelo SKU (já cadastrados) com o
 * desconto de cada um; item do mesmo produto MANTÉM o `_id` (cotações referenciam o item). Mesmas
 * regras da tela (`offer-rules.ts`): produto inativo não entra (salvo se já estava na oferta),
 * desconto coerente com o preço, sem sobreposição com outra oferta ativa e oferta divulgada por
 * campanha não muda. Nada é apagado: desativar é `ativa: false`.
 */

export interface OfferCandidate {
    codigo: string
    nome: string
    descricao: string
    ativa: boolean
    inicio: Date
    /** `null` = vigência indeterminada. */
    fim: Date | null
    filiais: "todas" | Types.ObjectId[]
    /** Linhas de preço de cada produto (#267); o desconto único de antes vira a linha "Todas as UFs". */
    itens: Array<{ sku: string; linhas: OfferLine[] }>
}

export interface OfferWrite extends Omit<OfferCandidate, "itens"> {
    /** `sku` acompanha o item só para quem chamou casar o produto (não é gravado). */
    itens: Array<{ productId: Types.ObjectId; linhas: OfferLine[]; sku: string }>
}

/**
 * Produto (`uf` ausente: todas as linhas dele) ou linha de preço recusada na oferta, com o motivo
 * para a linha da planilha.
 */
export interface OfferItemError {
    sku: string
    uf?: string
    motivo: string
}

/**
 * Linhas válidas e as recusadas (cada uma com o motivo). A recusa de uma linha de UF muda as UFs em
 * que a de "Todas as UFs" vale, por isso a conferência se repete até nenhuma linha cair.
 */
function checkLines(product: IProduct, linhas: OfferLine[], ufs: string[], periodo: ReturnType<typeof periodFromDates>, rotulos: Record<string, string>, today: string) {
    const base = basePriceTimeline(product.precos)
    const tabelas = conditionTimelines(product.precos)
    let valid = [...linhas]
    const errors: Array<{ uf: string; motivo: string }> = []
    for (;;) {
        const lineErrors = offerLineErrors(base, ufs, valid, periodo, today, { tabelas, rotulos })
        const bad = valid.map((line, index) => {
            const unknown = unknownCondition([line], rotulos)
            return unknown ? `Condição de pagamento inexistente ou arquivada: ${unknown}` : lineErrors[index]
        })
        if (!bad.some(Boolean)) return { valid, errors }
        valid.forEach((line, index) => {
            if (bad[index]) errors.push({ uf: line.uf, motivo: bad[index]! })
        })
        valid = valid.filter((_, index) => !bad[index])
    }
}

export type PreparedOffer = { ok: true; write: OfferWrite; itemErrors: OfferItemError[] } | { ok: false; motivo: string; itemErrors: OfferItemError[] }

export interface PrepareOffersOptions {
    /**
     * `refuse` (padrão, API de entrada): o primeiro produto com problema recusa a oferta inteira.
     * `skip` (planilha): junta o motivo de cada produto com problema em `itemErrors` e segue com
     * os válidos; sem nenhum válido, a oferta é recusada.
     */
    itemErrors?: "refuse" | "skip"
}

/** Oferta da planilha em que todos os produtos têm problema (cada linha mostra o seu motivo). */
const NO_VALID_ITEMS = "nenhum produto válido na oferta"

const intersects = (a: OfferWrite, b: OfferWrite) => {
    if (!a.ativa || !b.ativa) return false
    // Fim nulo = sem término.
    if ((b.fim && a.inicio > b.fim) || (a.fim && b.inicio > a.fim)) return false
    const products = new Set(a.itens.map((item) => String(item.productId)))
    if (!b.itens.some((item) => products.has(String(item.productId)))) return false
    if (a.filiais === "todas" || b.filiais === "todas") return true
    const branches = new Set(a.filiais.map(String))
    return b.filiais.some((id) => branches.has(String(id)))
}

/** Resolve SKUs e aplica as regras; devolve, na ordem, a gravação ou o motivo da recusa. */
export async function prepareOffers(companyId: string, candidates: OfferCandidate[], options: PrepareOffersOptions = {}): Promise<PreparedOffer[]> {
    const skip = options.itemErrors === "skip"
    const skus = [...new Set(candidates.flatMap((candidate) => candidate.itens.map((item) => item.sku.toUpperCase())))]
    const products = new Map(
        (
            (await Product.find({
                companyId,
                sku: { $in: skus },
            }).lean()) as IProduct[]
        ).map((product) => [product.sku, product]),
    )
    const byId = new Map([...products.values()].map((product) => [String(product._id), product]))
    const existing = new Map(
        (
            (await Offer.find({
                companyId,
                codigo: { $in: candidates.map((candidate) => candidate.codigo) },
            })
                .select("_id codigo itens")
                .lean()) as Array<Pick<IOffer, "_id" | "codigo" | "itens">>
        ).map((offer) => [offer.codigo, offer]),
    )
    const locked = new Map(
        (
            await Campaign.find({
                companyId,
                offerId: { $in: [...existing.values()].map((offer) => offer._id) },
                status: { $in: [...OFFER_LOCKING_CAMPAIGN_STATUSES] },
            })
                .select("codigo offerId")
                .lean()
        ).map((campaign) => [String(campaign.offerId), campaign.codigo]),
    )

    // UFs das filiais de cada oferta: cada linha vale contra a tabela das UFs em que vale (ADR 0004, #267).
    const [branches, rotulos] = await Promise.all([
        branchDirectory(companyId),
        activeConditionLabels(
            companyId,
            candidates.flatMap((candidate) => candidate.itens.map((item) => item.linhas)),
        ),
    ])
    const today = todayBrasilia()
    const accepted: OfferWrite[] = []
    const result: PreparedOffer[] = []
    for (const candidate of candidates) {
        const current = existing.get(candidate.codigo)
        const itemErrors: OfferItemError[] = []
        const refuse = (motivo: string) => result.push({ ok: false, motivo, itemErrors })
        const campaign = current ? locked.get(String(current._id)) : undefined
        if (campaign) {
            refuse(`oferta divulgada pela campanha ${campaign}: não pode mudar (desative-a no CRM ou use outro código)`)
            continue
        }
        const before = new Set((current?.itens ?? []).map((item) => String(item.productId)))
        const ufs = offerUfList(candidate.filiais, branches)
        const periodo = periodFromDates({ inicio: candidate.inicio, fim: candidate.fim })
        const itens: OfferWrite["itens"] = []
        let motivo: string | null = null
        for (const item of candidate.itens) {
            const sku = item.sku.toUpperCase()
            const product = products.get(sku)
            // `api`: texto da API de entrada (inalterado); `linha`: texto da linha da planilha.
            let problem: { api: string; linha: string } | null = null
            if (!product) problem = { api: `produto inexistente: ${sku}`, linha: `Produto não cadastrado: ${sku}. Cadastre em Produtos e importe de novo.` }
            else if (itens.some((other) => String(other.productId) === String(product._id))) problem = { api: `produto repetido na oferta: ${sku}`, linha: `Produto repetido na oferta: ${sku}` }
            else if (product.ativo === false && !before.has(String(product._id))) problem = { api: `produto inativo: ${sku}`, linha: `Produto inativo: ${sku}` }
            else if (new Set(item.linhas.map((line) => line.uf)).size !== item.linhas.length) problem = { api: `${sku}: UF repetida no produto`, linha: "UF repetida no produto" }
            if (problem && !skip) {
                motivo = problem.api
                break
            }
            if (problem) {
                itemErrors.push({ sku, motivo: problem.linha })
                continue
            }
            const checked = checkLines(product!, item.linhas, ufs, periodo, rotulos, today)
            if (checked.errors.length && !skip) {
                const first = checked.errors[0]!
                motivo = `${sku}: ${item.linhas.length > 1 || first.uf !== ALL_UFS ? `${ufLabel(first.uf)}: ` : ""}${first.motivo}`
                break
            }
            for (const error of checked.errors) itemErrors.push({ sku, uf: error.uf, motivo: error.motivo })
            if (checked.valid.length) itens.push({ productId: product!._id, linhas: checked.valid, sku })
        }
        if (motivo) {
            refuse(motivo)
            continue
        }
        if (skip && itens.length === 0) {
            refuse(NO_VALID_ITEMS)
            continue
        }
        const write: OfferWrite = { ...candidate, itens }
        const conflicts = (
            await findOverlaps(companyId, {
                id: current?._id,
                ativa: write.ativa,
                inicio: write.inicio,
                fim: write.fim,
                filiais: write.filiais,
                productIds: itens.map((item) => item.productId),
            })
        ).filter((conflict) => !accepted.some((other) => other.codigo === conflict.codigo))
        if (conflicts.length) {
            refuse(overlapMessage(conflicts, byId))
            continue
        }
        const twin = accepted.find((other) => intersects(other, write))
        if (twin) {
            refuse(`mesmo produto em outra oferta ativa do lote no mesmo período e filial (${twin.codigo})`)
            continue
        }
        accepted.push(write)
        result.push({ ok: true, write, itemErrors })
    }
    return result
}

/** Grava as ofertas preparadas e devolve quantas eram novas e quantas já existiam. */
export async function upsertOffers(companyId: string, offers: OfferWrite[], actor: string, now: Date): Promise<{ criadas: number; atualizadas: number }> {
    if (offers.length === 0) return { criadas: 0, atualizadas: 0 }
    const current = (await Offer.find({
        companyId,
        codigo: { $in: offers.map((offer) => offer.codigo) },
    })
        .select("codigo itens")
        .lean()) as Pick<IOffer, "codigo" | "itens">[]
    const existing = new Set(current.map((offer) => offer.codigo))
    const itemIds = new Map(current.flatMap((offer) => offer.itens.map((item) => [`${offer.codigo}|${String(item.productId)}`, item._id] as const)))
    const companyOid = new Types.ObjectId(companyId)
    const ops: AnyBulkWriteOperation[] = offers.map((offer) => ({
        updateOne: {
            filter: { companyId: companyOid, codigo: offer.codigo },
            update: {
                $set: {
                    nome: offer.nome,
                    descricao: offer.descricao,
                    ativa: offer.ativa,
                    vigencia: { inicio: offer.inicio, fim: offer.fim },
                    filiais: offer.filiais,
                    itens: offer.itens.map((item) => ({
                        _id: itemIds.get(`${offer.codigo}|${String(item.productId)}`) ?? new Types.ObjectId(),
                        productId: item.productId,
                        ...storedLines(item.linhas),
                    })),
                    updatedBy: actor,
                    updatedAt: now,
                },
                $setOnInsert: { createdBy: actor, createdAt: now },
            },
            upsert: true,
        },
    }))
    await Offer.bulkWrite(ops as never, { ordered: false })
    const criadas = offers.filter((offer) => !existing.has(offer.codigo)).length
    return { criadas, atualizadas: offers.length - criadas }
}

/** Ofertas da fonte (API de entrada): valida cada uma sozinha, resolve filiais e SKUs e grava. */
export async function applyExternalOffers({ companyId, source, items, now, token }: { companyId: string; source: SourceRef; items: unknown[]; now: Date; token?: string }): Promise<EntityApplyResult> {
    const tracker = ignoreTracker()
    const result: EntityApplyResult = {
        companyId,
        recebidos: items.length,
        criados: 0,
        atualizados: 0,
        ignorados: tracker.ignorados,
        detalhes: tracker.detalhes,
    }
    const branches = await Branch.find({ companyId, ativa: true }).select("_id codigo").lean()
    // Filial pelo código do CRM.
    const branchByCode = new Map<string, Types.ObjectId>(branches.map((branch) => [branch.codigo.toUpperCase(), branch._id]))

    const candidates: Array<{ indice: number; candidate: OfferCandidate }> = []
    const seen = new Set<string>()
    items.forEach((raw, indice) => {
        const parsed = externalOfferSchema.safeParse(raw)
        if (!parsed.success) return tracker.ignore("dados inválidos", indice, itemCode(raw, "codigo"))
        const offer = parsed.data
        if (seen.has(offer.codigo)) return tracker.ignore("código repetido no lote", indice, offer.codigo)
        if (offer.vigencia.fim && offer.vigencia.inicio > offer.vigencia.fim) return tracker.ignore("vigência: o início é depois do fim", indice, offer.codigo)
        let filiais: OfferCandidate["filiais"] = "todas"
        if (offer.filiais !== "todas") {
            const missing = offer.filiais.filter((code) => !branchByCode.has(code.toUpperCase()))
            if (missing.length) return tracker.ignore(`filial inexistente ou inativa: ${missing.join(", ")}`, indice, offer.codigo)
            filiais = [...new Set(offer.filiais.map((code) => String(branchByCode.get(code.toUpperCase()))))].map((id) => new Types.ObjectId(id))
        }
        seen.add(offer.codigo)
        candidates.push({
            indice,
            candidate: {
                codigo: offer.codigo,
                nome: offer.nome,
                descricao: (offer.descricao ?? "").trim(),
                ativa: offer.ativa ?? true,
                inicio: offer.vigencia.inicio,
                fim: offer.vigencia.fim ?? null,
                filiais,
                itens: offer.itens.map((item) => ({
                    sku: item.sku,
                    linhas: item.linhas ? item.linhas.map((line) => ({ uf: line.uf, desconto: line.desconto ?? null, condicoes: line.condicoes ?? {} })) : linesFromDiscount(item.desconto!),
                })),
            },
        })
    })
    const prepared = await prepareOffers(
        companyId,
        candidates.map((entry) => entry.candidate),
    )
    const writes: OfferWrite[] = []
    prepared.forEach((entry, position) => {
        const { indice, candidate } = candidates[position]!
        if (entry.ok) writes.push(entry.write)
        else tracker.ignore(entry.motivo, indice, candidate.codigo)
    })
    const { criadas, atualizadas } = await upsertOffers(companyId, writes, SYSTEM_USER, now)
    result.criados = criadas
    result.atualizados = atualizadas
    await markSyncSuccess(source.id, "ofertas", now)
    await recordAudit({
        companyId,
        userId: SYSTEM_USER,
        entidade: "SincronizacaoFonte",
        entidadeId: "ofertas",
        acao: "IMPORTAR",
        depois: {
            ...result,
            companyId: undefined,
            detalhes: undefined,
            fonte: source.nome,
            conector: source.conector,
            token,
        },
    })
    if (writes.length) await publishCatalogEvent(companyId, OFFERS_EVENT, { origem: "fonte" })
    loggerFor({ companyId }).info(
        {
            ...result,
            detalhes: result.detalhes.length,
            fonte: source.conector,
            entidade: "ofertas",
        },
        "[fontes] Dados gravados",
    )
    return result
}
