import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { AgentSession } from "@/lib/db/models/AgentSession"
import { Client } from "@/lib/db/models/Client"
import { Conversation } from "@/lib/db/models/Conversation"
import { Product } from "@/lib/db/models/Product"
import { SalesAgentSettings, type ISalesAgentSettings } from "@/lib/db/models/SalesAgentSettings"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { AuthorizationError } from "@/lib/auth/errors"
import { recordAudit } from "@/lib/audit/record"
import { loggerFor } from "@/lib/logger"
import { publishCompanyEvent } from "@/lib/pusher/channels"
import { getActiveCustomFields } from "@/features/custom-fields/services/custom-field-service"
import { getPurchaseRules, purchaseStatusFilter } from "@/features/clients/services/purchase-status-service"
import { availabilityOf, loadAiFeature } from "@/features/ai/server/settings"
import type { AiFeatureAvailability } from "@/features/ai/types"
import { SALES_AGENT_AUDIT_ENTITY, SALES_AGENT_SETTINGS_EVENT, SEGMENTS, type Segment } from "../constants"
import {
    DEFAULT_SALES_AGENT_CONFIG,
    generalDraftSchema,
    knowledgeSchema,
    opportunitiesSchema,
    qualificationSchema,
    topicsSchema,
    type SalesAgentConfig,
    type SalesAgentSectionInput,
} from "../schemas"
import type { SalesAgentSettingsDto } from "../types"
import { getStockSettings } from "@/features/stock/services/stock-service"
import { robotCheckerOf } from "./robot-check-service"
import { RETURNED_AWAITING_CLIENT_FILTER, missingMessage, missingToEnable, normalizeTriggers } from "../utils/rules"
import { simulationLogDays } from "../utils/simulation-log-limits"

/**
 * Configuração do Agente Vendedor da empresa (Configurações › Agente Vendedor). Cada aba grava a
 * sua seção (auditada com antes/depois); o interruptor tem regra própria (pré-requisitos ao ligar,
 * confirmação ao desligar com conversas em andamento). Configurar exige `sales_agent.configure` E
 * acesso a todas as filiais.
 */

export interface LoadedSettings {
    ativo: boolean
    config: SalesAgentConfig
    updatedAt: Date | null
}

/** Seções salvas validadas uma a uma; seção inválida (ou ausente) volta ao padrão. */
export function parseConfig(doc: Partial<ISalesAgentSettings> | null): SalesAgentConfig {
    const pick = <T>(schema: { safeParse: (value: unknown) => { success: boolean; data?: T } }, value: unknown, fallback: T): T => {
        const parsed = schema.safeParse(value)
        return parsed.success ? (parsed.data as T) : fallback
    }
    return {
        geral: pick(generalDraftSchema, doc?.geral, DEFAULT_SALES_AGENT_CONFIG.geral),
        qualificacao: pick(qualificationSchema, doc?.qualificacao, DEFAULT_SALES_AGENT_CONFIG.qualificacao),
        conhecimento: pick(knowledgeSchema, doc?.conhecimento, DEFAULT_SALES_AGENT_CONFIG.conhecimento),
        assuntos: pick(topicsSchema, doc?.assuntos, DEFAULT_SALES_AGENT_CONFIG.assuntos),
        oportunidades: pick(opportunitiesSchema, doc?.oportunidades, DEFAULT_SALES_AGENT_CONFIG.oportunidades),
    }
}

export async function loadSalesAgentSettings(companyId: string): Promise<LoadedSettings> {
    await dbConnect()
    const doc = (await SalesAgentSettings.findOne({ companyId: new Types.ObjectId(companyId) }).lean()) as ISalesAgentSettings | null
    return { ativo: doc?.ativo === true, config: parseConfig(doc), updatedAt: doc?.updatedAt ?? null }
}

export async function salesAgentAiAvailability(): Promise<AiFeatureAvailability> {
    const { settings } = await loadAiFeature("sales-agent")
    const availability = await availabilityOf("sales-agent", settings)
    return availability.available ? availability : { available: false, reason: "O serviço de IA está indisponível. O agente não responde até ele voltar; as conversas seguem para os vendedores." }
}

/** Configurar: `sales_agent.configure` e acesso a TODAS as filiais (escopo global). */
export async function assertCanConfigure(ctx: CompanyContext): Promise<void> {
    if (!ctx.can("sales_agent.configure")) throw new AuthorizationError(403)
    const scope = await ctx.scope("sales_agent.configure")
    const filial = scope.allowed ? scope.dimensions.filial : undefined
    if (!scope.allowed || (filial && filial.kind !== "global")) throw new DomainError(403, "Configurar o agente exige acesso a todas as filiais da empresa", "SALES_AGENT_SCOPE")
}

export async function activeProductCount(companyId: string): Promise<number> {
    await dbConnect()
    return Product.countDocuments({ companyId: new Types.ObjectId(companyId), ativo: true })
}

async function segmentCounts(companyId: string): Promise<Record<Segment, number>> {
    const rules = await getPurchaseRules(companyId)
    const base = { companyId: new Types.ObjectId(companyId) }
    // Mesma ordem do `segmentOf`: com compra e Importância alta é Conta A, antes da situação de compra.
    const notA = { "importancia.nivel": { $ne: "alta" as const } }
    const [prospect, contaA, inativo, emRisco, recorrente] = await Promise.all([
        Client.countDocuments({ ...base, ...purchaseStatusFilter(rules, ["sem_compra"]) }),
        Client.countDocuments({ ...base, "importancia.nivel": "alta", ...purchaseStatusFilter(rules, ["ativo", "em_risco", "inativo"]) }),
        Client.countDocuments({ ...base, ...notA, ...purchaseStatusFilter(rules, ["inativo"]) }),
        Client.countDocuments({ ...base, ...notA, ...purchaseStatusFilter(rules, ["em_risco"]) }),
        Client.countDocuments({ ...base, ...notA, ...purchaseStatusFilter(rules, ["ativo"]) }),
    ])
    const counts = { prospect, conta_a: contaA, inativo, em_risco: emRisco, recorrente }
    return Object.fromEntries(SEGMENTS.map((segment) => [segment, counts[segment]])) as Record<Segment, number>
}

/** Conversas com o agente agora: atendimentos abertos e devolvidas que esperam o cliente. */
export async function countActiveSessions(companyId: string): Promise<number> {
    await dbConnect()
    const id = new Types.ObjectId(companyId)
    const [sessions, returned] = await Promise.all([AgentSession.countDocuments({ companyId: id, status: "ativo" }), Conversation.countDocuments({ companyId: id, ...RETURNED_AWAITING_CLIENT_FILTER })])
    return sessions + returned
}

export async function getSalesAgentSettings(ctx: CompanyContext): Promise<SalesAgentSettingsDto> {
    const [loaded, ia, produtosAtivos, attributes, conversasAtivas, segmentos, stock, feature] = await Promise.all([
        loadSalesAgentSettings(ctx.companyId),
        salesAgentAiAvailability(),
        activeProductCount(ctx.companyId),
        getActiveCustomFields(ctx.companyId, "produtos"),
        countActiveSessions(ctx.companyId),
        segmentCounts(ctx.companyId),
        getStockSettings(ctx.companyId),
        loadAiFeature("sales-agent"),
    ])
    return {
        estoque: stock.ativo,
        ativo: loaded.ativo,
        config: loaded.config,
        faltando: missingToEnable(loaded.config, { aiAvailable: ia.available, activeProducts: produtosAtivos }),
        ia,
        roboIa: { disponivel: robotCheckerOf(feature.settings) !== null },
        // R1 (ZC-70): o aviso do Simulador mostra o prazo dos logs definido na integração.
        simuladorRetencaoDias: simulationLogDays(feature.settings),
        conversasAtivas,
        atributos: attributes.filter((attr) => !attr.permissao).map((attr) => ({ chave: attr.chave, rotulo: attr.rotulo, tipo: attr.tipo, opcoes: attr.opcoes, interno: attr.interno })),
        produtosAtivos,
        segmentos,
        updatedAt: loaded.updatedAt ? loaded.updatedAt.toISOString() : null,
    }
}

/** Atributo referenciado precisa existir (ativo) e não ser interno; a família precisa ser lista. */
async function assertAttributes(companyId: string, input: SalesAgentSectionInput) {
    const attributes = await getActiveCustomFields(companyId, "produtos")
    const byKey = new Map(attributes.map((attr) => [attr.chave, attr]))
    const check = (key: string | null | undefined, label: string, options: { list?: boolean } = {}) => {
        if (!key) return
        const attr = byKey.get(key)
        if (!attr) throw new DomainError(422, `${label}: atributo do produto não encontrado`, "ATTRIBUTE_NOT_FOUND")
        if (attr.interno) throw new DomainError(422, `${label}: atributo interno não pode ser usado pelo agente`, "ATTRIBUTE_INTERNAL")
        if (options.list && attr.tipo !== "lista") throw new DomainError(422, `${label}: escolha um atributo do tipo lista`, "ATTRIBUTE_NOT_LIST")
    }
    for (const question of input.qualificacao ?? []) check(question.atributo, `Pergunta "${question.informacao}"`)
    check(input.conhecimento?.familiaAtributo, "Família", { list: true })
    for (const key of input.conhecimento?.substitutoAtributos ?? []) check(key, "Atributos que o substituto mantém")
    check(input.oportunidades?.atributoChave, "Atributo-chave")
    check(input.oportunidades?.atributoComplementar, "Atributo complementar")
}

async function publish(companyId: string) {
    await publishCompanyEvent({ companyId, filialId: null, event: SALES_AGENT_SETTINGS_EVENT, payload: {} })
}

export async function saveSalesAgentSections(ctx: CompanyContext, input: SalesAgentSectionInput): Promise<SalesAgentSettingsDto> {
    await assertCanConfigure(ctx)
    await dbConnect()
    await assertAttributes(ctx.companyId, input)
    const before = await loadSalesAgentSettings(ctx.companyId)
    // Ligado, o nome não pode ficar vazio (é exigido para ligar).
    if (before.ativo && input.geral && input.geral.nome.trim().length < 2) throw new DomainError(422, "Com o agente ligado, o nome é obrigatório", "AGENT_NAME_REQUIRED")
    const $set: Record<string, unknown> = { updatedBy: ctx.auth.userId, updatedAt: new Date() }
    const antes: Record<string, unknown> = {}
    const depois: Record<string, unknown> = {}
    for (const key of ["geral", "qualificacao", "conhecimento", "assuntos", "oportunidades"] as const) {
        // Sem "Pedido de cotação", preço e compra ficam desligados (o agente envia a cotação).
        const value = key === "assuntos" && input.assuntos ? { ...input.assuntos, gatilhos: normalizeTriggers(input.assuntos.gatilhos) } : input[key]
        if (value === undefined) continue
        $set[key] = value
        if (JSON.stringify(before.config[key]) !== JSON.stringify(value)) {
            antes[key] = before.config[key]
            depois[key] = value
        }
    }
    await SalesAgentSettings.updateOne({ companyId: new Types.ObjectId(ctx.companyId) }, { $set, $setOnInsert: { ativo: false, ativadoEm: null } }, { upsert: true })
    if (Object.keys(depois).length) {
        await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: SALES_AGENT_AUDIT_ENTITY, entidadeId: ctx.companyId, acao: "ATUALIZAR", antes, depois })
        loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ secoes: Object.keys(depois) }, "[sales-agent] Configuração alterada")
        await publish(ctx.companyId)
    }
    return getSalesAgentSettings(ctx)
}

/**
 * Liga ou desliga. Ligar exige os pré-requisitos (422 com o que falta). Desligar com conversas em
 * andamento exige `confirmar` (409 com o total); confirmado, cada conversa segue a regra de destino
 * da passagem (vendedor da carteira ou Bolsão), sem mensagem ao cliente.
 */
export async function toggleSalesAgent(ctx: CompanyContext, input: { ativo: boolean; confirmar?: boolean }): Promise<SalesAgentSettingsDto> {
    await assertCanConfigure(ctx)
    const before = await loadSalesAgentSettings(ctx.companyId)
    if (input.ativo === before.ativo) return getSalesAgentSettings(ctx)
    if (input.ativo) {
        const [ia, produtos] = await Promise.all([salesAgentAiAvailability(), activeProductCount(ctx.companyId)])
        const missing = missingToEnable(before.config, { aiAvailable: ia.available, activeProducts: produtos })
        if (missing.length) throw new DomainError(422, missingMessage(missing), "AGENT_MISSING_REQUIREMENTS", { faltando: missing })
    } else {
        const active = await countActiveSessions(ctx.companyId)
        if (active > 0 && !input.confirmar) {
            throw new DomainError(409, `${active} conversas estão com o agente agora. Ao desligar, elas vão para o vendedor de cada cliente ou para o Bolsão.`, "AGENT_HAS_CONVERSATIONS", { conversas: active })
        }
    }
    await SalesAgentSettings.updateOne(
        { companyId: new Types.ObjectId(ctx.companyId) },
        { $set: { ativo: input.ativo, ativadoEm: input.ativo ? new Date() : null, updatedBy: ctx.auth.userId, updatedAt: new Date() } },
        { upsert: true },
    )
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: SALES_AGENT_AUDIT_ENTITY, entidadeId: ctx.companyId, acao: "ATUALIZAR", antes: { ativo: before.ativo }, depois: { ativo: input.ativo } })
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ ativo: input.ativo }, "[sales-agent] Agente ligado/desligado")
    if (!input.ativo) {
        const { closeAllSessionsOnDisable } = await import("./session-service")
        await closeAllSessionsOnDisable(ctx.companyId)
    }
    await publish(ctx.companyId)
    return getSalesAgentSettings(ctx)
}
