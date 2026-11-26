import { fallbackChoices } from "@/features/ai/schemas"
import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Product } from "@/lib/db/models/Product"
import { SalesAgentCard, type ISalesAgentCard } from "@/lib/db/models/SalesAgentCard"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { recordAudit } from "@/lib/audit/record"
import { loggerFor } from "@/lib/logger"
import { publishCompanyEvent } from "@/lib/pusher/channels"
import { generateAi } from "@/lib/ai/generate"
import { availabilityOf, loadAiFeature } from "@/features/ai/server/settings"
import { SALES_AGENT_AUDIT_ENTITY, SALES_AGENT_SETTINGS_EVENT } from "../constants"
import { cardInputSchema, type CardInput } from "../schemas"
import type { KnowledgeCardDto, KnowledgeCardsDto } from "../types"
import { superiorFamilyError } from "../utils/rules"
import { publicProductAttributes, toCatalogProduct } from "./catalog-service"
import { assertCanConfigure, loadSalesAgentSettings } from "./settings-service"

/**
 * Fichas de conhecimento (aba Conhecimento): uma por valor do atributo-família. Família sem ficha
 * ativa é apresentada só pelos atributos. "Sugerir fichas" escreve rascunhos (inativos, com o selo
 * "Sugerida pela IA") a partir dos produtos da família, sem sobrescrever ficha existente.
 */

async function familyAttribute(companyId: string) {
    const settings = await loadSalesAgentSettings(companyId)
    const key = settings.config.conhecimento.familiaAtributo
    if (!key) return null
    return (await publicProductAttributes(companyId)).find((attr) => attr.chave === key && attr.tipo === "lista") ?? null
}

function toDto(familia: string, card: ISalesAgentCard | undefined, produtos: number): KnowledgeCardDto {
    return {
        id: card ? String(card._id) : null,
        familia,
        produtos,
        paraQueServe: card?.paraQueServe ?? "",
        quandoIndicar: card?.quandoIndicar ?? "",
        quandoNaoIndicar: card?.quandoNaoIndicar ?? "",
        diferenciais: card?.diferenciais ?? [],
        faq: card?.faq ?? [],
        familiaSuperior: card?.familiaSuperior ?? null,
        ativa: card?.ativa ?? false,
        sugeridaPorIa: card?.sugeridaPorIa ?? false,
        atualizadaEm: card ? new Date(card.updatedAt).toISOString() : null,
    }
}

export async function listKnowledgeCards(ctx: CompanyContext): Promise<KnowledgeCardsDto> {
    await dbConnect()
    const attr = await familyAttribute(ctx.companyId)
    if (!attr) return { familiaAtributo: null, fichas: [] }
    const companyId = new Types.ObjectId(ctx.companyId)
    const [cards, counts] = await Promise.all([
        SalesAgentCard.find({ companyId }).lean() as Promise<ISalesAgentCard[]>,
        Product.aggregate<{ _id: string; total: number }>([{ $match: { companyId, ativo: true } }, { $group: { _id: `$campos.${attr.chave}`, total: { $sum: 1 } } }]),
    ])
    const byFamily = new Map(cards.map((card) => [card.familia, card]))
    const total = new Map(counts.map((row) => [String(row._id), row.total]))
    return { familiaAtributo: { chave: attr.chave, rotulo: attr.rotulo }, fichas: attr.opcoes.map((familia) => toDto(familia, byFamily.get(familia), total.get(familia) ?? 0)) }
}

export async function saveKnowledgeCard(ctx: CompanyContext, familia: string, input: CardInput): Promise<KnowledgeCardDto> {
    await assertCanConfigure(ctx)
    const data = cardInputSchema.parse(input)
    const attr = await familyAttribute(ctx.companyId)
    if (!attr || !attr.opcoes.includes(familia)) throw new DomainError(404, "Família não encontrada")
    if (data.familiaSuperior && !attr.opcoes.includes(data.familiaSuperior)) throw new DomainError(422, "Família superior não encontrada", "FAMILY_NOT_FOUND")
    const companyId = new Types.ObjectId(ctx.companyId)
    const cards = (await SalesAgentCard.find({ companyId }).select("familia familiaSuperior").lean()) as Array<Pick<ISalesAgentCard, "familia" | "familiaSuperior">>
    const superiors = new Map(cards.map((card) => [card.familia, card.familiaSuperior ?? null]))
    const cycle = superiorFamilyError(familia, data.familiaSuperior, superiors)
    if (cycle) throw new DomainError(422, cycle, "FAMILY_CYCLE", { campo: "familiaSuperior" })
    const before = (await SalesAgentCard.findOne({ companyId, familia }).lean()) as ISalesAgentCard | null
    const now = new Date()
    const saved = (await SalesAgentCard.findOneAndUpdate(
        { companyId, familia },
        { $set: { ...data, sugeridaPorIa: false, updatedBy: ctx.auth.userId, updatedAt: now }, $setOnInsert: { createdAt: now } },
        { upsert: true, returnDocument: "after" },
    ).lean()) as ISalesAgentCard
    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: SALES_AGENT_AUDIT_ENTITY,
        entidadeId: String(saved._id),
        acao: before ? "ATUALIZAR" : "CRIAR",
        antes: before ? { familia, paraQueServe: before.paraQueServe, ativa: before.ativa, familiaSuperior: before.familiaSuperior } : undefined,
        depois: { familia, ficha: true, paraQueServe: saved.paraQueServe, ativa: saved.ativa, familiaSuperior: saved.familiaSuperior },
    })
    await publishCompanyEvent({ companyId: ctx.companyId, filialId: null, event: SALES_AGENT_SETTINGS_EVENT, payload: { fichas: true } })
    const produtos = await Product.countDocuments({ companyId, ativo: true, [`campos.${attr.chave}`]: familia })
    return toDto(familia, saved, produtos)
}

/**
 * Exclui a ficha da família: a família continua (é opção do atributo) e volta a "Sem ficha" — o
 * agente a apresenta só pelos atributos. Auditado e publicado na empresa.
 */
export async function deleteKnowledgeCard(ctx: CompanyContext, familia: string): Promise<KnowledgeCardDto> {
    await assertCanConfigure(ctx)
    await dbConnect()
    const attr = await familyAttribute(ctx.companyId)
    const companyId = new Types.ObjectId(ctx.companyId)
    const before = (await SalesAgentCard.findOneAndDelete({ companyId, familia }).lean()) as ISalesAgentCard | null
    if (!attr || !before) throw new DomainError(404, "Ficha não encontrada")
    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: SALES_AGENT_AUDIT_ENTITY,
        entidadeId: String(before._id),
        acao: "EXCLUIR",
        antes: { familia, paraQueServe: before.paraQueServe, ativa: before.ativa, familiaSuperior: before.familiaSuperior },
        depois: { familia, ficha: false },
    })
    await publishCompanyEvent({ companyId: ctx.companyId, filialId: null, event: SALES_AGENT_SETTINGS_EVENT, payload: { fichas: true } })
    const produtos = await Product.countDocuments({ companyId, ativo: true, [`campos.${attr.chave}`]: familia })
    return toDto(familia, undefined, produtos)
}

const suggestionSchemaText = `{"paraQueServe": "...", "quandoIndicar": "...", "quandoNaoIndicar": "...", "diferenciais": ["..."]}`

/** Rascunhos das famílias SEM ficha, escritos pela IA a partir dos produtos (nunca inventa número). */
export async function suggestKnowledgeCards(ctx: CompanyContext): Promise<{ sugeridas: number; aviso: string | null }> {
    await assertCanConfigure(ctx)
    const attr = await familyAttribute(ctx.companyId)
    if (!attr) throw new DomainError(422, "Escolha o atributo que define a família antes de sugerir fichas", "FAMILY_ATTRIBUTE_REQUIRED")
    const { settings } = await loadAiFeature("sales-agent")
    const availability = await availabilityOf("sales-agent", settings)
    if (!availability.available || !settings.provider || !settings.model) throw new DomainError(409, availability.reason ?? "O serviço de IA está indisponível", "AI_UNAVAILABLE")
    const companyId = new Types.ObjectId(ctx.companyId)
    const existing = new Set((await SalesAgentCard.find({ companyId }).select("familia").lean()).map((card) => card.familia))
    const attributes = await publicProductAttributes(ctx.companyId)
    let count = 0
    let failed = 0
    for (const familia of attr.opcoes.filter((value) => !existing.has(value))) {
        const products = await Product.find({ companyId, ativo: true, [`campos.${attr.chave}`]: familia }).select("nome descricao categoria campos").limit(20).lean()
        if (products.length === 0) continue
        const lines = products.map((product) => {
            const item = toCatalogProduct(product as never, attributes, attr.chave)
            return `- ${item.nome}: ${item.descricao} ${Object.entries(item.atributos).map(([key, value]) => `${key}=${value}`).join("; ")}`
        })
        const result = await generateAi({
            provider: settings.provider,
            model: settings.model,
            variant: settings.variant,
            fallbacks: fallbackChoices(settings.fallbacks),
            instructions: `Você escreve fichas de conhecimento de famílias de produtos para um agente de atendimento, em português do Brasil. Use SOMENTE o que está nos produtos: não invente números, garantias, prazos nem comparações. Responda só com JSON no formato ${suggestionSchemaText}.`,
            prompt: `Família: ${familia}\nProdutos:\n${lines.join("\n")}`,
            timeoutMs: 30_000,
            usage: { feature: "sales-agent", companyId: ctx.companyId },
        })
        const parsed = result.ok ? parseSuggestion(result.text) : null
        if (!parsed) {
            failed += 1
            continue
        }
        const now = new Date()
        await SalesAgentCard.updateOne(
            { companyId, familia },
            { $setOnInsert: { ...parsed, faq: [], familiaSuperior: null, ativa: false, sugeridaPorIa: true, updatedBy: ctx.auth.userId, createdAt: now, updatedAt: now } },
            { upsert: true },
        )
        count += 1
    }
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ sugeridas: count, falhas: failed }, "[sales-agent] Fichas sugeridas pela IA")
    if (count) await publishCompanyEvent({ companyId: ctx.companyId, filialId: null, event: SALES_AGENT_SETTINGS_EVENT, payload: { fichas: true } })
    return { sugeridas: count, aviso: failed ? `${failed} família(s) não receberam sugestão. Tente de novo mais tarde.` : null }
}

export function parseSuggestion(raw: string): Pick<CardInput, "paraQueServe" | "quandoIndicar" | "quandoNaoIndicar" | "diferenciais"> | null {
    const start = raw.indexOf("{")
    const end = raw.lastIndexOf("}")
    if (start < 0 || end <= start) return null
    try {
        const value = JSON.parse(raw.slice(start, end + 1)) as Record<string, unknown>
        const text = (key: string, max: number) => (typeof value[key] === "string" ? (value[key] as string).trim().slice(0, max) : "")
        const paraQueServe = text("paraQueServe", 1000)
        if (paraQueServe.length < 2) return null
        const diferenciais = Array.isArray(value.diferenciais) ? value.diferenciais.filter((item): item is string => typeof item === "string" && item.trim() !== "").slice(0, 10).map((item) => item.trim().slice(0, 200)) : []
        return { paraQueServe, quandoIndicar: text("quandoIndicar", 1000), quandoNaoIndicar: text("quandoNaoIndicar", 1000), diferenciais }
    } catch {
        return null
    }
}
