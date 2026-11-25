import { dbConnect } from "@/lib/db"
import { WhatsAppPricingEntry, type IWhatsAppPricingEntry } from "@/lib/db/models/WhatsAppPricingEntry"
import { WhatsAppSentMessage } from "@/lib/db/models/WhatsAppSentMessage"
import type { AuthContext } from "@/lib/auth/context"
import { recordAudit } from "@/lib/audit/record"
import { loggerFor } from "@/lib/logger"
import { entriesOf, entryAt, pricingCategories, type PricingEntryLike } from "./categories"
import { DEFAULT_SERVICE_FREE_TIER, KNOWN_PRICING_CATEGORIES, SERVICE_FREE_TIER_ITEM, SERVICE_FREE_TIER_LABEL, categoryLabel } from "./constants"
import { brDayStart } from "./estimate"
import type { PricingSaveInput } from "./schemas"
import type { PricingRowDto, PricingTableDto } from "./types"

/**
 * Preços por mensagem da Meta no Brasil (integração Meta › Custos, ZC-45). Recurso GLOBAL: valem para todas as
 * empresas. Cada gravação acrescenta entradas (histórico com vigência), nunca sobrescreve, e é auditada
 * (`PrecoWhatsApp`) com o valor que valia antes na mesma data.
 */

type Actor = Pick<AuthContext, "userId" | "authId">

export async function loadPricingEntries(): Promise<IWhatsAppPricingEntry[]> {
    await dbConnect()
    return (await WhatsAppPricingEntry.find({}).sort({ vigenteDesde: -1, createdAt: -1 }).lean()) as IWhatsAppPricingEntry[]
}

const iso = (value: Date | string) => new Date(value).toISOString()

function rowOf(entries: readonly IWhatsAppPricingEntry[], item: string, rotulo: string, conhecida: boolean, now: Date): PricingRowDto {
    const current = entryAt(entries, item, now)
    const all = entriesOf(entries, item)
    const history = (entry: PricingEntryLike) => ({ valor: entry.valor, vigenteDesde: iso(entry.vigenteDesde), criadoEm: iso(entry.createdAt) })
    return {
        item,
        rotulo,
        conhecida,
        valor: current?.valor ?? null,
        vigenteDesde: current ? iso(current.vigenteDesde) : null,
        proximas: all.filter((entry) => new Date(entry.vigenteDesde).getTime() > now.getTime()).map(history),
        historico: all.filter((entry) => new Date(entry.vigenteDesde).getTime() <= now.getTime()).map(history),
    }
}

/** Categorias vistas nos envios (cobrança informada pela Meta) — só os nomes, de todas as empresas. */
async function seenCategories(): Promise<string[]> {
    const values = (await WhatsAppSentMessage.distinct("cobranca.categoria")) as unknown[]
    return values.filter((value): value is string => typeof value === "string" && value.length > 0)
}

export async function getPricingTable(now = new Date()): Promise<PricingTableDto> {
    const entries = await loadPricingEntries()
    const seen = [...(await seenCategories()), ...entries.map((entry) => entry.item)]
    const known = KNOWN_PRICING_CATEGORIES as readonly string[]
    const franquia = rowOf(entries, SERVICE_FREE_TIER_ITEM, SERVICE_FREE_TIER_LABEL, true, now)
    return {
        pais: "BR",
        moeda: "BRL",
        linhas: pricingCategories(seen).map((item) => rowOf(entries, item, categoryLabel(item), known.includes(item), now)),
        franquia: franquia.valor === null ? { ...franquia, valor: DEFAULT_SERVICE_FREE_TIER } : franquia,
    }
}

export async function savePricing(input: PricingSaveInput, actor: Actor, now = new Date()): Promise<PricingTableDto> {
    const entries = await loadPricingEntries()
    const rows = input.linhas.map((row) => ({ ...row, data: brDayStart(row.vigenteDesde) }))
    const antes = Object.fromEntries(rows.map((row) => [`${row.item}@${row.vigenteDesde}`, entryAt(entries, row.item, row.data)?.valor ?? null]))
    await WhatsAppPricingEntry.insertMany(rows.map((row) => ({ item: row.item, valor: row.valor, vigenteDesde: row.data, criadoPor: actor.userId, createdAt: now })))
    await recordAudit({
        userId: actor.userId,
        authId: actor.authId,
        entidade: "PrecoWhatsApp",
        entidadeId: "meta",
        acao: "ATUALIZAR",
        antes,
        depois: Object.fromEntries(rows.map((row) => [`${row.item}@${row.vigenteDesde}`, row.valor])),
    })
    loggerFor({ module: "whatsapp-costs", userId: actor.userId }).info({ itens: rows.map((row) => row.item) }, "[whatsapp] Preços por mensagem atualizados")
    return getPricingTable(now)
}
