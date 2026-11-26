import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { ClientPurchase } from "@/lib/db/models/ClientPurchase"
import { ClassificadorClassChange } from "@/lib/db/models/ClassificadorClassChange"
import { ClassificadorExplanation } from "@/lib/db/models/ClassificadorExplanation"
import type { IClient } from "@/lib/db/models/Client"
import type { CompanyContext } from "@/lib/auth/context"
import { loggerFor } from "@/lib/logger"
import { findScopedClient } from "@/features/clients/services/client-access"
import { CLASSIFICADOR_SIGNALS, NO_CLASS_LABEL, SIGNAL_LABELS } from "../constants"
import type { ClassChangeDto, ClientClassificadorDto } from "../types"
import { badgeOf } from "../utils/client-classificador"
import { generateText, readyFeature } from "./ai-call"
import { loadCatalogFamilies } from "./catalog"
import { loadClassificador, type LoadedClassificador } from "./settings-store"

/**
 * O Classificador na ficha do cliente (mesma permissão e escopo de ver clientes): selo da classe com a
 * nota, recompra, próxima compra prevista, última mudança de classe, histórico e o "Por que".
 * Desligado, nada aparece (`ativo: false`).
 */

export { badgeOf }

const frequencyOf = (client: IClient, settings: LoadedClassificador) => (settings.recompra.periodoMeses === 24 ? client.frequenciaCompra24mDias : client.frequenciaCompra12mDias) ?? null

/** Sinais da empresa, com o peso de cada um. */
function signalsOf(settings: LoadedClassificador, sinais: Record<string, number>) {
    return CLASSIFICADOR_SIGNALS.map((signal) => ({ sinal: signal, nota: Math.round(Number(sinais[signal]) || 0), peso: settings.pesos[signal] }))
}

export async function getClientClassificador(ctx: CompanyContext, clientId: string): Promise<ClientClassificadorDto> {
    await dbConnect()
    const client = await findScopedClient(ctx, clientId)
    const settings = await loadClassificador(ctx.companyId)
    if (!settings.ativo) return { ativo: false, badge: null, sinais: [], mudanca: null, frequenciaMediaDias: null, ultimaCompraEm: null }
    const stored = client.classificador
    const sinais = (stored?.sinais ?? null) as Record<string, number> | null
    return {
        ativo: true,
        badge: badgeOf(stored, settings.classes),
        sinais: sinais ? signalsOf(settings, sinais) : [],
        mudanca: stored?.mudanca ? { de: { nome: stored.mudanca.deNome, cor: stored.mudanca.deCor }, em: new Date(stored.mudanca.em).toISOString() } : null,
        frequenciaMediaDias: frequencyOf(client, settings),
        ultimaCompraEm: client.ultimaCompraEm ? new Date(client.ultimaCompraEm).toISOString() : null,
    }
}

export async function getClientClassHistory(ctx: CompanyContext, clientId: string): Promise<ClassChangeDto[]> {
    await dbConnect()
    const client = await findScopedClient(ctx, clientId)
    if (!(await loadClassificador(ctx.companyId)).ativo) return []
    const rows = (await ClassificadorClassChange.find({ companyId: new Types.ObjectId(ctx.companyId), clientId: client._id }).sort({ em: -1 }).limit(100).lean()) as Array<{
        em: Date
        de?: { nome: string; cor: string } | null
        para?: { nome: string; cor: string } | null
    }>
    return rows.map((row) => ({ em: new Date(row.em).toISOString(), de: row.de ? { nome: row.de.nome, cor: row.de.cor } : null, para: row.para ? { nome: row.para.nome, cor: row.para.cor } : null }))
}

/** A explicação nunca cita dinheiro: texto com valor monetário é descartado (fica só com as notas). */
const MONEY = /R\$|\breais\b|\bmil\b|\d+[.,]\d{2}\b|\$\s?\d/i
export const mentionsMoney = (text: string) => MONEY.test(text)

/**
 * "Por que {classe}?": explicação em linguagem natural (uma por classificação, guardada). Vai para a
 * IA só a classe, as notas e os pesos, a frequência média, as datas das compras e os nomes das
 * famílias. Nunca valores em dinheiro. IA indisponível ou resposta inválida → `null` (a tela mostra
 * só as notas, sem erro).
 */
export async function getClientExplanation(ctx: CompanyContext, clientId: string): Promise<{ texto: string | null }> {
    await dbConnect()
    const client = await findScopedClient(ctx, clientId)
    const settings = await loadClassificador(ctx.companyId)
    const stored = client.classificador
    if (!settings.ativo || !stored?.classificadoEm || !stored.sinais) return { texto: null }
    const companyId = new Types.ObjectId(ctx.companyId)
    const cached = (await ClassificadorExplanation.findOne({ companyId, clientId: client._id, classificadoEm: stored.classificadoEm }).select("texto").lean()) as { texto: string } | null
    if (cached) return { texto: cached.texto }
    try {
        const ready = await readyFeature("classificador-explanation")
        if (!ready) return { texto: null }
        const catalog = await loadCatalogFamilies(ctx.companyId)
        const purchases = ((await ClientPurchase.find({ companyId, clientId: client._id }).sort({ data: -1 }).limit(200).select("data productId").lean()) as Array<{ data: Date; productId?: Types.ObjectId | null }>).map((row) => ({
            data: row.data as Date | null,
            productId: row.productId ? String(row.productId) : null,
        }))
        const badge = badgeOf(stored, settings.classes)
        const sinais = stored.sinais as Record<string, number>
        const productIds = purchases.flatMap((row) => (row.productId ? [row.productId] : []))
        const prompt = JSON.stringify({
            classe: badge.classe?.nome ?? NO_CLASS_LABEL,
            nota: badge.nota,
            sinais: signalsOf(settings, sinais).map((item) => ({ sinal: SIGNAL_LABELS[item.sinal], nota: item.nota, peso: item.peso })),
            frequenciaMediaDias: frequencyOf(client, settings),
            datasDeCompra: [...new Set(purchases.flatMap((row) => (row.data ? [new Date(row.data).toISOString().slice(0, 10)] : [])))].sort().reverse().slice(0, 12),
            familiasCompradas: [...new Set(productIds.map((id) => catalog.familyOf(id)).filter((family): family is string => Boolean(family)))],
            hoje: new Date().toISOString().slice(0, 10),
        })
        const text = await generateText("classificador-explanation", ready, prompt, ctx.companyId, 20_000)
        if (!text || mentionsMoney(text)) return { texto: null }
        const texto = text.replace(/\s+/g, " ").slice(0, 400)
        await ClassificadorExplanation.updateOne({ companyId, clientId: client._id, classificadoEm: stored.classificadoEm }, { $setOnInsert: { texto, criadaEm: new Date() } }, { upsert: true })
        return { texto }
    } catch (error) {
        loggerFor({ companyId: ctx.companyId }).warn({ err: error instanceof Error ? error.message : String(error) }, "[classificador] Explicação indisponível")
        return { texto: null }
    }
}
