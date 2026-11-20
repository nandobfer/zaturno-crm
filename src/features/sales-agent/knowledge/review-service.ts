import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { CustomField } from "@/lib/db/models/CustomField"
import { Product } from "@/lib/db/models/Product"
import { SalesAgentCard } from "@/lib/db/models/SalesAgentCard"
import { SalesAgentKnowledgeDocument } from "@/lib/db/models/SalesAgentKnowledgeDocument"
import { SalesAgentKnowledgeSuggestion, type ISalesAgentKnowledgeSuggestion } from "@/lib/db/models/SalesAgentKnowledgeSuggestion"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { recordAudit } from "@/lib/audit/record"
import { publishCompanyEvent } from "@/lib/pusher/channels"
import { createCustomField, toCustomFieldDto, updateCustomField } from "@/features/custom-fields/services/custom-field-service"
import { customFieldInputSchema } from "@/features/custom-fields/schemas"
import type { CustomFieldDto } from "@/features/custom-fields/types"
import { publishCatalogEvent } from "@/features/products/services/catalog-events"
import { PRODUCTS_EVENT } from "@/features/products/constants"
import { cardInputSchema, type CardInput } from "../schemas"
import { SALES_AGENT_AUDIT_ENTITY, SALES_AGENT_SETTINGS_EVENT } from "../constants"
import { assertCanConfigure, loadSalesAgentSettings } from "../services/settings-service"
import { KNOWLEDGE_AUDIT_ENTITY, KNOWLEDGE_EVENT, KNOWLEDGE_MESSAGES } from "./constants"
import type { KnowledgeDecisionInput } from "./schemas"
import type { KnowledgeDecisionResultDto, KnowledgeSuggestionDto, KnowledgeSuggestionsDto } from "./types"
import { isEmptyFieldValue, normalizeKnowledgeText } from "./utils"
import { valueForAttribute } from "./suggestion-extraction"

/**
 * Revisão das sugestões de um documento (SOMENTE servidor). Famílias e fichas: quem configura o
 * agente. Atributos novos e valores: também quem gerencia Configurações › Produtos (403 sem). O aceite
 * confere de novo que o campo continua vazio — preenchido à mão depois da sugestão = "Já preenchido".
 */

type Suggestion = ISalesAgentKnowledgeSuggestion

/** Tipos que alteram o cadastro de produtos (opção do atributo da família, atributo novo, valor): exigem `settings.products.manage`. */
const PRODUCT_TYPES = new Set(["familia", "atributo", "valor"])

class Rejected extends Error {}

async function productAttributes(companyId: string): Promise<CustomFieldDto[]> {
    const fields = await CustomField.find({ companyId: new Types.ObjectId(companyId), entidade: "produtos", arquivadoEm: null }).lean()
    return fields.map((field) => toCustomFieldDto(field as never))
}

async function familyAttributeOf(companyId: string, attributes: readonly CustomFieldDto[]): Promise<CustomFieldDto | null> {
    const key = (await loadSalesAgentSettings(companyId)).config.conhecimento.familiaAtributo
    return attributes.find((attribute) => attribute.chave === key && attribute.tipo === "lista") ?? null
}

export async function listKnowledgeSuggestions(ctx: CompanyContext, documentId: string): Promise<KnowledgeSuggestionsDto> {
    await assertCanConfigure(ctx)
    await dbConnect()
    if (!Types.ObjectId.isValid(documentId)) throw new DomainError(404, "Documento não encontrado")
    const companyId = new Types.ObjectId(ctx.companyId)
    const doc = await SalesAgentKnowledgeDocument.findOne({ _id: new Types.ObjectId(documentId), companyId }).select("nome").lean()
    if (!doc) throw new DomainError(404, "Documento não encontrado")
    const rows = (await SalesAgentKnowledgeSuggestion.find({ companyId, documentId: doc._id, estado: "pendente" }).sort({ createdAt: 1 }).limit(5000).lean()) as Suggestion[]
    const productIds = [...new Set(rows.flatMap((row) => (row.productId ? [String(row.productId)] : [])))].map((id) => new Types.ObjectId(id))
    const products = productIds.length ? await Product.find({ companyId, _id: { $in: productIds } }).select("nome sku").lean() : []
    const byId = new Map(products.map((product) => [String(product._id), product]))
    const pendingAttributes = new Set(rows.filter((row) => row.tipo === "atributo").map((row) => normalizeKnowledgeText(row.atributoRotulo ?? "")))
    const toDto = (row: Suggestion): KnowledgeSuggestionDto => {
        const product = row.productId ? byId.get(String(row.productId)) : undefined
        return {
            id: String(row._id),
            tipo: row.tipo,
            familia: row.familia,
            produto: product ? { id: String(product._id), nome: product.nome, sku: product.sku ?? null } : null,
            atributo: row.atributoRotulo ? { chave: row.atributoChave, rotulo: row.atributoRotulo } : null,
            valor: row.valor,
            dados: row.dados ?? {},
            trecho: row.trecho,
            aguardaAtributo: row.tipo === "valor" && !row.atributoChave && pendingAttributes.has(normalizeKnowledgeText(row.atributoRotulo ?? "")),
        }
    }
    // Valor cujo produto saiu do catálogo não aparece.
    const visible = rows.filter((row) => row.tipo !== "valor" || byId.has(String(row.productId)))
    return {
        documento: { id: String(doc._id), nome: doc.nome },
        familias: visible.filter((row) => row.tipo === "familia").map(toDto),
        fichas: visible.filter((row) => row.tipo === "ficha").map(toDto),
        atributos: [...visible.filter((row) => row.tipo === "atributo"), ...visible.filter((row) => row.tipo === "valor")].map(toDto),
        podeAlterarProdutos: ctx.can("settings.products.manage"),
    }
}

async function acceptFamily(ctx: CompanyContext, row: Suggestion, attributes: CustomFieldDto[]) {
    const family = await familyAttributeOf(ctx.companyId, attributes)
    if (!family) throw new Rejected("Escolha o atributo que define a família antes de aceitar famílias")
    const nome = row.familia ?? ""
    if (family.opcoes.some((option) => normalizeKnowledgeText(option) === normalizeKnowledgeText(nome))) return
    const updated = await updateCustomField(ctx, family.id, { opcoes: [...family.opcoes, nome] }, ["produtos"])
    attributes.splice(attributes.findIndex((attribute) => attribute.id === family.id), 1, updated)
}

async function acceptCard(ctx: CompanyContext, row: Suggestion, attributes: CustomFieldDto[], edited: CardInput | undefined) {
    const family = await familyAttributeOf(ctx.companyId, attributes)
    const familia = family?.opcoes.find((option) => normalizeKnowledgeText(option) === normalizeKnowledgeText(row.familia ?? ""))
    if (!familia) throw new Rejected("Aceite a família antes da ficha")
    const data = cardInputSchema.parse({ ...(edited ?? row.dados), familiaSuperior: null, ativa: false })
    const now = new Date()
    // Ficha existente nunca é trocada: o upsert só cria.
    const result = await SalesAgentCard.updateOne(
        { companyId: new Types.ObjectId(ctx.companyId), familia },
        { $setOnInsert: { ...data, ativa: false, sugeridaPorIa: true, updatedBy: ctx.auth.userId, createdAt: now, updatedAt: now } },
        { upsert: true },
    )
    if (result.upsertedCount === 0) throw new Rejected("Já preenchido: a família já tem ficha")
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: SALES_AGENT_AUDIT_ENTITY, entidadeId: String(result.upsertedId), acao: "CRIAR", depois: { familia, ficha: true, sugeridaPorIa: true, origem: "base de conhecimento" } })
}

async function acceptAttribute(ctx: CompanyContext, row: Suggestion, attributes: CustomFieldDto[]) {
    const rotulo = row.atributoRotulo ?? ""
    let attribute = attributes.find((item) => normalizeKnowledgeText(item.rotulo) === normalizeKnowledgeText(rotulo))
    if (!attribute) {
        const tipo = row.dados.tipo === "lista" ? "lista" : "texto"
        const opcoes = Array.isArray(row.dados.opcoes) ? (row.dados.opcoes as unknown[]).filter((option): option is string => typeof option === "string" && option.trim() !== "") : []
        const input = customFieldInputSchema.parse({ entidade: "produtos", rotulo, tipo: tipo === "lista" && opcoes.length === 0 ? "texto" : tipo, opcoes })
        attribute = await createCustomField(ctx, input)
        attributes.push(attribute)
    }
    // Os valores que esperavam por este atributo passam a apontar para ele.
    await SalesAgentKnowledgeSuggestion.updateMany(
        { companyId: new Types.ObjectId(ctx.companyId), tipo: "valor", estado: "pendente", atributoChave: null, atributoRotulo: row.atributoRotulo },
        { $set: { atributoChave: attribute.chave, atributoRotulo: attribute.rotulo, updatedAt: new Date() } },
    )
}

async function acceptValue(ctx: CompanyContext, row: Suggestion, attributes: CustomFieldDto[]) {
    if (!row.atributoChave) throw new Rejected("Aceite o atributo novo antes dos valores dele")
    let attribute = attributes.find((item) => item.chave === row.atributoChave)
    if (!attribute) throw new Rejected("O atributo não existe mais")
    const valor = valueForAttribute(attribute, row.valor ?? "")
    if ((attribute.tipo === "lista" || attribute.tipo === "lista_multipla") && !attribute.opcoes.includes(valor)) {
        // Opções só crescem: o valor do documento entra como opção nova da lista.
        attribute = await updateCustomField(ctx, attribute.id, { opcoes: [...attribute.opcoes, valor] }, ["produtos"])
        attributes.splice(attributes.findIndex((item) => item.id === attribute!.id), 1, attribute)
    }
    const stored = attribute.tipo === "lista_multipla" ? [valor] : valor
    const path = `campos.${attribute.chave}`
    const companyId = new Types.ObjectId(ctx.companyId)
    const product = await Product.findOne({ _id: row.productId, companyId }).select(`nome ${path}`).lean()
    if (!product) throw new Rejected("O produto não existe mais")
    if (!isEmptyFieldValue((product.campos as Record<string, unknown> | undefined)?.[attribute.chave])) throw new Rejected("Já preenchido")
    // Só grava se o campo continua vazio (preenchido à mão no meio do caminho = recusa o aceite).
    const result = await Product.updateOne(
        { _id: product._id, companyId, $or: [{ [path]: { $exists: false } }, { [path]: null }, { [path]: "" }, { [path]: { $size: 0 } }] },
        { $set: { [path]: stored, updatedAt: new Date() } },
    )
    if (result.modifiedCount === 0) throw new Rejected("Já preenchido")
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: "Produto", entidadeId: String(product._id), acao: "ATUALIZAR", antes: { campos: { [attribute.chave]: null } }, depois: { campos: { [attribute.chave]: stored }, origem: "base de conhecimento" } })
    await publishCatalogEvent(ctx.companyId, PRODUCTS_EVENT, { productId: String(product._id) })
}

/** Aceita ou recusa sugestões (uma ou em lote). Sugestões já decididas ou de outra empresa são ignoradas. */
export async function decideKnowledgeSuggestions(ctx: CompanyContext, input: KnowledgeDecisionInput): Promise<KnowledgeDecisionResultDto> {
    await assertCanConfigure(ctx)
    await dbConnect()
    const companyId = new Types.ObjectId(ctx.companyId)
    const rows = (await SalesAgentKnowledgeSuggestion.find({ companyId, _id: { $in: input.ids.map((id) => new Types.ObjectId(id)) }, estado: "pendente" }).lean()) as Suggestion[]
    if (rows.some((row) => PRODUCT_TYPES.has(row.tipo)) && !ctx.can("settings.products.manage")) throw new DomainError(403, KNOWLEDGE_MESSAGES.productsRequired, "PRODUCTS_MANAGE_REQUIRED")
    if (input.ficha && rows.length !== 1) throw new DomainError(422, "Edite uma ficha por vez", "ONE_CARD_AT_A_TIME")
    // Atributos novos antes dos valores que dependem deles; famílias antes das fichas.
    const order = { familia: 0, atributo: 1, ficha: 2, valor: 3 } as const
    rows.sort((a, b) => order[a.tipo] - order[b.tipo])
    const attributes = await productAttributes(ctx.companyId)
    const result: KnowledgeDecisionResultDto = { aceitas: 0, recusadas: 0, falhas: [] }
    const documents = new Set<string>()
    let cardsChanged = false
    for (const row of rows) {
        const decided = { decididaPor: ctx.auth.userId, decididaEm: new Date(), updatedAt: new Date() }
        if (input.decisao === "recusar") {
            await SalesAgentKnowledgeSuggestion.updateOne({ _id: row._id, companyId, estado: "pendente" }, { $set: { estado: "recusada", ...decided } })
            result.recusadas += 1
            documents.add(String(row.documentId))
            continue
        }
        try {
            if (row.tipo === "familia") await acceptFamily(ctx, row, attributes)
            else if (row.tipo === "ficha") await acceptCard(ctx, row, attributes, input.ficha)
            else if (row.tipo === "atributo") await acceptAttribute(ctx, row, attributes)
            else await acceptValue(ctx, row, attributes)
            await SalesAgentKnowledgeSuggestion.updateOne({ _id: row._id, companyId, estado: "pendente" }, { $set: { estado: "aceita", ...decided } })
            result.aceitas += 1
            documents.add(String(row.documentId))
            if (row.tipo === "familia" || row.tipo === "ficha") cardsChanged = true
        } catch (error) {
            if (error instanceof Rejected) result.falhas.push({ id: String(row._id), motivo: error.message })
            else if (error instanceof DomainError) result.falhas.push({ id: String(row._id), motivo: error.message })
            else throw error
        }
    }
    if (result.aceitas || result.recusadas) {
        await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: KNOWLEDGE_AUDIT_ENTITY, entidadeId: [...documents].join(","), acao: input.decisao === "aceitar" ? "APROVAR" : "RECUSAR", depois: { aceitas: result.aceitas, recusadas: result.recusadas, falhas: result.falhas.length } })
        for (const documentId of documents) await publishCompanyEvent({ companyId: ctx.companyId, filialId: null, event: KNOWLEDGE_EVENT, payload: { documentId } })
        if (cardsChanged) await publishCompanyEvent({ companyId: ctx.companyId, filialId: null, event: SALES_AGENT_SETTINGS_EVENT, payload: { fichas: true } })
    }
    return result
}
