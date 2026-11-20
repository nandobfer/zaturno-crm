import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { AgentMemory, type AgentMemoryScope, type IAgentMemory } from "@/lib/db/models/AgentMemory"
import { DomainError } from "@/lib/auth/company-route"
import { recordAudit } from "@/lib/audit/record"
import { loggerFor } from "@/lib/logger"
import { integrationChannel, publishCompanyEvent, publishToChannels } from "@/lib/pusher/channels"
import { userDisplayNames } from "@/features/users/services/user-display-names"
import { AI_MEMORIES_UPDATED_EVENT, AI_MEMORY_AUDIT_ENTITY } from "../constants"
import type { MemoryDto, MemoryMutationResult } from "../types"
import { formatMemory } from "./summary"

/**
 * Memórias (instruções permanentes) do Agente Vendedor: `global` (integração de IA) e `empresa`
 * (Configurações › Agente Vendedor). Criar e editar passam pelo uso "Resumo" (texto formatado +
 * resumo de uma linha). Excluir remove (a auditoria guarda o texto). Até 50 por escopo.
 */

export const AGENT_MEMORY_LIMIT = 50

export interface MemoryScopeRef {
    escopo: AgentMemoryScope
    companyId: string | null
}

export interface MemoryActor {
    userId: string
    authId?: string
}

function scopeFilter(scope: MemoryScopeRef) {
    return { escopo: scope.escopo, companyId: scope.escopo === "global" ? null : new Types.ObjectId(scope.companyId!) }
}

export function toMemoryDto(memory: Pick<IAgentMemory, "_id" | "texto" | "resumo" | "createdAt" | "updatedAt" | "updatedBy">, names: ReadonlyMap<string, string>): MemoryDto {
    return {
        id: String(memory._id),
        texto: memory.texto,
        resumo: memory.resumo,
        autor: names.get(memory.updatedBy) ?? null,
        criadaEm: new Date(memory.createdAt).toISOString(),
        atualizadaEm: new Date(memory.updatedAt).toISOString(),
    }
}

async function namesFor(memories: Pick<IAgentMemory, "updatedBy">[]): Promise<Map<string, string>> {
    const ids = [...new Set(memories.map((memory) => memory.updatedBy).filter((id) => Types.ObjectId.isValid(id)))]
    return ids.length ? await userDisplayNames(ids) : new Map()
}

async function publish(scope: MemoryScopeRef) {
    if (scope.escopo === "global") await publishToChannels([integrationChannel("ai")], AI_MEMORIES_UPDATED_EVENT, { escopo: "global" })
    else await publishCompanyEvent({ companyId: scope.companyId!, filialId: null, event: "sales-agent-memories-updated", payload: {} })
}

export async function listAgentMemories(scope: MemoryScopeRef): Promise<MemoryDto[]> {
    await dbConnect()
    const rows = (await AgentMemory.find(scopeFilter(scope)).sort({ createdAt: -1 }).limit(AGENT_MEMORY_LIMIT).lean()) as IAgentMemory[]
    const names = await namesFor(rows)
    return rows.map((row) => toMemoryDto(row, names))
}

/** Textos das memórias para o contexto do agente (globais primeiro). */
export async function agentMemoryTexts(companyId: string): Promise<{ globais: string[]; empresa: string[] }> {
    await dbConnect()
    const [globais, empresa] = await Promise.all([
        AgentMemory.find(scopeFilter({ escopo: "global", companyId: null })).sort({ createdAt: 1 }).select("texto").lean(),
        AgentMemory.find(scopeFilter({ escopo: "empresa", companyId })).sort({ createdAt: 1 }).select("texto").lean(),
    ])
    return { globais: globais.map((row) => row.texto), empresa: empresa.map((row) => row.texto) }
}

export async function createAgentMemory(scope: MemoryScopeRef, texto: string, actor: MemoryActor): Promise<MemoryMutationResult> {
    await dbConnect()
    if ((await AgentMemory.countDocuments(scopeFilter(scope))) >= AGENT_MEMORY_LIMIT) {
        throw new DomainError(409, `Limite de ${AGENT_MEMORY_LIMIT} memórias atingido. Exclua uma antes de adicionar outra.`, "MEMORY_LIMIT")
    }
    const formatted = await formatMemory(texto, scope.companyId)
    const now = new Date()
    const memory = (await AgentMemory.create({ ...scopeFilter(scope), texto: formatted.texto, resumo: formatted.resumo, createdBy: actor.userId, updatedBy: actor.userId, createdAt: now, updatedAt: now })).toObject() as IAgentMemory
    await recordAudit({ companyId: scope.companyId, userId: actor.userId, authId: actor.authId, entidade: AI_MEMORY_AUDIT_ENTITY, entidadeId: String(memory._id), acao: "CRIAR", depois: { escopo: scope.escopo, texto: memory.texto } })
    loggerFor({ ...(scope.companyId ? { companyId: scope.companyId } : {}), userId: actor.userId }).info({ escopo: scope.escopo, formatadaPorIa: formatted.formatadaPorIa }, "[ai] Memória do agente criada")
    await publish(scope)
    return { memoria: toMemoryDto(memory, await namesFor([memory])), formatadaPorIa: formatted.formatadaPorIa }
}

async function findMemory(scope: MemoryScopeRef, id: string): Promise<IAgentMemory> {
    if (!Types.ObjectId.isValid(id)) throw new DomainError(404, "Memória não encontrada")
    const memory = (await AgentMemory.findOne({ ...scopeFilter(scope), _id: id }).lean()) as IAgentMemory | null
    if (!memory) throw new DomainError(404, "Memória não encontrada")
    return memory
}

export async function updateAgentMemory(scope: MemoryScopeRef, id: string, texto: string, actor: MemoryActor): Promise<MemoryMutationResult> {
    await dbConnect()
    const current = await findMemory(scope, id)
    const formatted = await formatMemory(texto, scope.companyId)
    const updated = (await AgentMemory.findOneAndUpdate(
        { _id: current._id },
        { $set: { texto: formatted.texto, resumo: formatted.resumo, updatedBy: actor.userId, updatedAt: new Date() } },
        { returnDocument: "after" },
    ).lean()) as IAgentMemory
    await recordAudit({ companyId: scope.companyId, userId: actor.userId, authId: actor.authId, entidade: AI_MEMORY_AUDIT_ENTITY, entidadeId: id, acao: "ATUALIZAR", antes: { texto: current.texto }, depois: { texto: updated.texto } })
    await publish(scope)
    return { memoria: toMemoryDto(updated, await namesFor([updated])), formatadaPorIa: formatted.formatadaPorIa }
}

export async function deleteAgentMemory(scope: MemoryScopeRef, id: string, actor: MemoryActor): Promise<void> {
    await dbConnect()
    const current = await findMemory(scope, id)
    await AgentMemory.deleteOne({ _id: current._id })
    await recordAudit({ companyId: scope.companyId, userId: actor.userId, authId: actor.authId, entidade: AI_MEMORY_AUDIT_ENTITY, entidadeId: id, acao: "EXCLUIR", antes: { escopo: scope.escopo, texto: current.texto } })
    await publish(scope)
}
