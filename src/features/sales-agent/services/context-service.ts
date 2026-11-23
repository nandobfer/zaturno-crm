import { Types } from "mongoose"
import { OPEN_LEAD_FILTER } from "@/features/funnel/constants"
import { format, subMonths } from "date-fns"
import { ptBR } from "date-fns/locale"
import { dbConnect } from "@/lib/db"
import { Campaign } from "@/lib/db/models/Campaign"
import { Client } from "@/lib/db/models/Client"
import { Company } from "@/lib/db/models/Company"
import { Contact } from "@/lib/db/models/Contact"
import type { IConversation } from "@/lib/db/models/Conversation"
import { Lead } from "@/lib/db/models/Lead"
import { Message, type IMessage } from "@/lib/db/models/Message"
import { Product } from "@/lib/db/models/Product"
import { SalesAgentCard } from "@/lib/db/models/SalesAgentCard"
import { loggerFor } from "@/lib/logger"
import { messagePreviewText } from "@/features/conversations/utils/message-text"
import { readyTranscript } from "@/features/conversations/utils/transcription"
import { getPurchaseRules, clientPurchaseStatus } from "@/features/clients/services/purchase-status-service"
import { getClientFleet, getClientPurchaseSummary, getClientPurchases } from "@/features/data-sources/panels/service"
import { turnChannels } from "@/features/engramind/constants"
import { getMemoryContext } from "@/features/engramind/server/memory-context"
import { loadAiFeature } from "@/features/ai/server/settings"
import type { Segment } from "../constants"
import type { AgentContext, KnowledgeCard, PurchaseProfile } from "../engine/types"
import { segmentOf, firstName } from "../utils/rules"
import { loadAgentCatalog, toCatalogProduct, type AgentCatalog } from "./catalog-service"
import { formatSimulatedContactBlock } from "../utils/memory-block"
import { loadSalesAgentSettings } from "./settings-service"
import { agentCompanyContext } from "./system-context"
import { getStockSettings } from "@/features/stock/services/stock-service"
import { hasConsultableKnowledge } from "../knowledge/search-service"
import { agentStages, labelOf, type FunnelBoardDto } from "@/features/funnel/board"
import { getFunnelBoard } from "@/features/funnel/services/funnel-board-service"
import { inAgentStage } from "../utils/rules"

/**
 * Monta o contexto do Agente Vendedor (SOMENTE servidor) — a lista POSITIVA do que vai ao serviço
 * de IA. Nunca entram: preço, custo, valores de compra, faturamento, ticket, crédito, títulos,
 * atributos internos, campos personalizados do cliente, dados de outros clientes ou empresas.
 */

const HISTORY_LIMIT = 30
const PROFILE_TIMEOUT_MS = 12_000

const monthYear = (value: string | Date | null | undefined) => (value ? format(new Date(value), "MMMM 'de' yyyy", { locale: ptBR }) : null)

export async function activeCards(companyId: string): Promise<KnowledgeCard[]> {
    const cards = await SalesAgentCard.find({ companyId: new Types.ObjectId(companyId), ativa: true }).lean()
    return cards.map((card) => ({
        familia: card.familia,
        paraQueServe: card.paraQueServe,
        quandoIndicar: card.quandoIndicar,
        quandoNaoIndicar: card.quandoNaoIndicar,
        diferenciais: card.diferenciais ?? [],
        faq: card.faq ?? [],
        familiaSuperior: card.familiaSuperior ?? null,
    }))
}

/** Lead em andamento do cliente (ou do contato não identificado). */
export async function openLeadFor(companyId: string, conversation: Pick<IConversation, "clientId" | "contactId">) {
    const filter = conversation.clientId ? { clientId: conversation.clientId } : { contactId: conversation.contactId }
    return Lead.findOne({ companyId: new Types.ObjectId(companyId), ...OPEN_LEAD_FILTER, ...filter }).sort({ createdAt: -1 }).lean()
}

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
        return await Promise.race([promise, new Promise<T>((_, reject) => (timer = setTimeout(() => reject(new Error("timeout")), ms)))])
    } finally {
        if (timer) clearTimeout(timer)
    }
}

/** Segmento do cliente pela situação de compra (cortes da empresa/filial) e pela Importância (Conta A). */
export async function segmentFor(companyId: string, clientId: Types.ObjectId | null): Promise<Segment> {
    if (!clientId) return "prospect"
    const client = await Client.findOne({ _id: clientId, companyId }).select("filialId ultimaCompraEm importancia").lean()
    if (!client) return "prospect"
    const status = clientPurchaseStatus(await getPurchaseRules(companyId), client.filialId, client.ultimaCompraEm).status
    return segmentOf({ identified: true, purchaseStatus: status, importancia: client.importancia?.nivel ?? null })
}

/**
 * Perfil de compra do cliente identificado, SEM valores: mais comprados e compras de 24 meses
 * ligados ao catálogo pelo código (SKU), última compra e o resumo da frota. Fonte fora do ar (ou
 * lenta): perfil vazio com `indisponivel` — o agente atende sem histórico.
 */
export async function loadPurchaseProfile(companyId: string, clientId: Types.ObjectId | null, segmento: Segment, grupo: "jogadas" | "controle", catalog: AgentCatalog): Promise<PurchaseProfile> {
    const empty: PurchaseProfile = { segmento, grupo, indisponivel: false, ultimaCompra: null, maisComprados: [], compras: [], frota: [] }
    if (!clientId) return empty
    const ctx = await agentCompanyContext(companyId)
    if (!ctx) return empty
    try {
        const [summary, purchases, fleet] = await withTimeout(Promise.all([getClientPurchaseSummary(ctx, String(clientId)), getClientPurchases(ctx, String(clientId), 0), getClientFleet(ctx, String(clientId))]), PROFILE_TIMEOUT_MS)
        const codes = [...new Set([...summary.maisComprados.map((item) => item.codigo), ...purchases.itens.map((item) => item.codigo)].filter(Boolean).map((code) => code.toUpperCase()))]
        const products = codes.length ? await Product.find({ companyId: new Types.ObjectId(companyId), sku: { $in: codes } }).select("sku nome descricao categoria campos").lean() : []
        const bySku = new Map(products.map((product) => [product.sku, toCatalogProduct(product as never, catalog.attributes, catalog.familyAttribute?.chave ?? null)]))
        const link = (codigo: string, descricao: string) => {
            const product = bySku.get(codigo.toUpperCase())
            // Fora do catálogo: só a descrição, sem família nem atributos.
            return product ? { descricao: product.nome, produtoId: product.id, familia: product.familia, atributos: product.atributos } : { descricao, produtoId: null, familia: null, atributos: {} }
        }
        const since = subMonths(new Date(), 24)
        return {
            ...empty,
            ultimaCompra: monthYear(summary.ultimaCompra),
            maisComprados: summary.maisComprados.map((item) => ({ ...link(item.codigo, item.descricao), ultima: monthYear(item.ultima) })),
            compras: purchases.itens
                .filter((item) => item.tipo === "item" && new Date(item.data) >= since)
                .slice(0, 60)
                .map((item) => ({ ...link(item.codigo, item.descricao), data: monthYear(item.data) ?? item.data })),
            frota: fleet.modelos.slice(0, 8).map((model) => ({ segmento: model.modelo ?? "Não informado", quantidade: model.quantidade <= 2 ? "poucos" : model.quantidade <= 10 ? `cerca de ${Math.round(model.quantidade / 2) * 2}` : "muitos" })),
        }
    } catch (error) {
        loggerFor({ companyId }).warn({ err: error instanceof Error ? error.message : String(error) }, "[sales-agent] Fonte de compras indisponível no atendimento")
        return { ...empty, indisponivel: true }
    }
}

function historyLine(message: IMessage): AgentContext["historico"][number] | null {
    // Áudio transcrito entra como a fala do cliente (Resumo, memórias e decisões do agente).
    const transcript = readyTranscript(message.conteudo)
    const texto = message.tipo === "text" ? (message.conteudo?.texto ?? "") : transcript ? `(áudio) ${transcript}` : messagePreviewText(message.tipo, message.conteudo)
    if (!texto.trim()) return null
    const autor = message.autor === "cliente" ? "cliente" : message.autor === "agente" ? "agente" : message.autor === "usuario" ? "vendedor" : "sistema"
    return { autor, texto: texto.slice(0, 1000), em: format(new Date(message.enviadaEm), "dd/MM HH:mm") }
}

/** Por que o agente não pode enviar cotação neste atendimento (`null` = pode). */
export function quoteBlocker(clientId: unknown, leadStage: string | null, board?: FunnelBoardDto): string | null {
    if (!clientId) return "o contato não está vinculado a um cliente"
    const stages = board ? agentStages(board) : undefined
    if (leadStage && !inAgentStage(leadStage, stages)) {
        const names = (stages ?? ["prospeccao", "lead"]).map((key) => labelOf(board, key)).join(" ou ")
        return `o lead não está em ${names}`
    }
    return null
}

export interface ContextInput {
    companyId: string
    conversation: Pick<IConversation, "_id" | "contactId" | "clientId">
    segmento: Segment
    grupo: "jogadas" | "controle"
    /** Mensagens a excluir do histórico (as novas, que vão separadas). */
    excludeMessageIds?: readonly string[]
    /** Configuração em edição (simulador); ausente = a salva. */
    configOverride?: AgentContext["config"]
    /** Memórias do contato do simulador (em memória; o canal do contato não é lido). */
    contactMemories?: Array<{ id: string; texto: string }>
    /** Histórico do simulador. */
    history?: AgentContext["historico"]
}

export async function buildAgentContext(input: ContextInput): Promise<{ context: AgentContext; catalog: AgentCatalog }> {
    await dbConnect()
    const { companyId, conversation } = input
    // Memórias (ZC-2): blocos prontos do Engramind, nos canais montados no servidor a partir da empresa e
    // do contato da conversa. Nunca lança: fora do ar usa o cache (ou segue sem memórias).
    const channels = turnChannels(companyId, String(conversation.contactId))
    const [company, settings, feature, permanentes, cards, contact, client, stock, baseConhecimento] = await Promise.all([
        Company.findById(companyId).select("nome").lean(),
        loadSalesAgentSettings(companyId),
        loadAiFeature("sales-agent"),
        getMemoryContext(companyId, channels.permanentes),
        activeCards(companyId),
        Contact.findOne({ _id: conversation.contactId, companyId }).select("nome cargo").lean(),
        conversation.clientId ? Client.findOne({ _id: conversation.clientId, companyId }).select("razaoSocial nomeFantasia cidade uf").lean() : null,
        // Estoque (issue #116): com fonte, o agente ganha consultar_estoque; sem fonte, não fala de estoque.
        getStockSettings(companyId),
        // Base de conhecimento (issue #285): com documento ativo e lido, o agente ganha consultar_base_conhecimento.
        hasConsultableKnowledge(companyId),
    ])
    const config = input.configOverride ?? settings.config
    const catalog = await loadAgentCatalog(companyId, config.conhecimento.familiaAtributo)
    const [perfil, lead, contactMemories, history, campanha, board] = await Promise.all([
        loadPurchaseProfile(companyId, conversation.clientId, input.segmento, input.grupo, catalog),
        openLeadFor(companyId, conversation),
        input.contactMemories ? Promise.resolve(formatSimulatedContactBlock(input.contactMemories)) : getMemoryContext(companyId, channels.contato).then((result) => result.block),
        input.history ? Promise.resolve(input.history) : loadHistory(companyId, conversation._id, input.excludeMessageIds ?? []),
        loadCampaign(companyId, conversation._id),
        getFunnelBoard(companyId),
    ])
    const nome = contact?.nome ?? ""
    const context: AgentContext = {
        empresa: { nome: company?.nome ?? "" },
        config,
        instrucoesBase: feature.settings.instructions,
        maxMessageLength: feature.settings.maxMessageLength,
        memorias: { permanentes: permanentes.block, contato: contactMemories },
        // Família sem ficha ativa é apresentada só pelos atributos.
        fichas: cards,
        atributos: catalog.attributes.map((attr) => ({ chave: attr.chave, rotulo: attr.rotulo, tipo: attr.tipo, opcoes: attr.opcoes })),
        familiaRotulo: catalog.familyAttribute?.rotulo ?? null,
        contato: { nome, primeiroNome: firstName(nome), identificado: Boolean(conversation.clientId), cargo: contact?.cargo || null },
        cliente: client ? { nome: client.nomeFantasia || client.razaoSocial, cidade: client.cidade || null, uf: client.uf || null } : null,
        lead: lead ? { etapa: labelOf(board, lead.etapa) } : null,
        campanha,
        perfil,
        historico: history,
        cotacaoIndisponivel: quoteBlocker(conversation.clientId, lead?.etapa ?? null, board),
        estoque: stock.ativo,
        baseConhecimento,
    }
    return { context, catalog }
}

async function loadHistory(companyId: string, conversationId: Types.ObjectId, exclude: readonly string[]): Promise<AgentContext["historico"]> {
    const rows = (await Message.find({ companyId, conversationId, ...(exclude.length ? { _id: { $nin: exclude.map((id) => new Types.ObjectId(id)) } } : {}) })
        .sort({ enviadaEm: -1 })
        .limit(HISTORY_LIMIT)
        .lean()) as IMessage[]
    return rows
        .reverse()
        .map(historyLine)
        .filter((line): line is NonNullable<typeof line> => line !== null)
}

/** Campanha da mensagem mais recente com `campanhaId`: o agente continua a partir dela. */
async function loadCampaign(companyId: string, conversationId: Types.ObjectId): Promise<AgentContext["campanha"]> {
    const last = (await Message.findOne({ companyId, conversationId, campanhaId: { $ne: null } }).sort({ enviadaEm: -1 }).lean()) as IMessage | null
    if (!last?.campanhaId) return null
    const campaign = await Campaign.findOne({ _id: last.campanhaId, companyId }).select("nome").lean()
    return campaign ? { nome: campaign.nome, mensagem: messagePreviewText(last.tipo, last.conteudo).slice(0, 1000) } : null
}
