import { randomUUID } from "node:crypto"
import { DomainError } from "@/lib/auth/company-route"
import { recordAudit } from "@/lib/audit/record"
import { loggerFor } from "@/lib/logger"
import { integrationChannel, publishCompanyEvent, publishToChannels } from "@/lib/pusher/channels"
import { GLOBAL_CHANNEL, companyChannel } from "@/features/engramind/constants"
import { toMemoryDomainError } from "@/features/engramind/server/errors"
import {
    agentClient,
    authorNames,
    countActiveMemories,
    createChannelMemory,
    deleteChannelMemory,
    getChannelMemory,
    listChannelMemories,
    toMemoryDto,
    updateChannelMemory,
    userOrigin,
} from "@/features/engramind/server/memories"
import { AI_MEMORIES_UPDATED_EVENT, AI_MEMORY_AUDIT_ENTITY } from "../constants"
import type { MemoryDto, MemoryMutationResult } from "../types"

/**
 * Memórias (instruções permanentes) do Agente Vendedor: `global` (integração de IA) e `empresa`
 * (Configurações › Agente Vendedor). A fonte é o Engramind (ZC-2): canal `zaturno/vendedor/global` e
 * `zaturno/empresas/<companyId>`, gravados com o token do agente e a origem `usuario` (id de quem
 * escreveu). O resumo é o título do Redator do Engramind. Excluir apaga (a auditoria guarda o texto).
 * Até 50 ativas por escopo. Engramind fora do ar → erro acionável (503), sem fila: a pessoa está na tela.
 */

export const AGENT_MEMORY_LIMIT = 50

export type AgentMemoryScope = "global" | "empresa"

export interface MemoryScopeRef {
    escopo: AgentMemoryScope
    companyId: string | null
}

export interface MemoryActor {
    userId: string
    authId?: string
}

function channelOf(scope: MemoryScopeRef): string {
    return scope.escopo === "global" ? GLOBAL_CHANNEL : companyChannel(scope.companyId!)
}

const companyOf = (scope: MemoryScopeRef) => (scope.escopo === "global" ? null : scope.companyId)

async function publish(scope: MemoryScopeRef) {
    if (scope.escopo === "global") await publishToChannels([integrationChannel("ai")], AI_MEMORIES_UPDATED_EVENT, { escopo: "global" })
    else await publishCompanyEvent({ companyId: scope.companyId!, filialId: null, event: "sales-agent-memories-updated", payload: {} })
}

async function guarded<T>(run: () => Promise<T>): Promise<T> {
    try {
        return await run()
    } catch (error) {
        throw toMemoryDomainError(error)
    }
}

export async function listAgentMemories(scope: MemoryScopeRef): Promise<MemoryDto[]> {
    return guarded(async () => {
        const rows = await listChannelMemories([channelOf(scope)], companyOf(scope))
        const names = await authorNames(rows)
        return rows.slice(0, AGENT_MEMORY_LIMIT).map((row) => toMemoryDto(row, names))
    })
}

export async function createAgentMemory(scope: MemoryScopeRef, texto: string, actor: MemoryActor): Promise<MemoryMutationResult> {
    return guarded(async () => {
        const channel = channelOf(scope)
        const client = await agentClient()
        if ((await countActiveMemories(channel, companyOf(scope), client)) >= AGENT_MEMORY_LIMIT) {
            throw new DomainError(409, `Limite de ${AGENT_MEMORY_LIMIT} memórias atingido. Exclua uma antes de adicionar outra.`, "MEMORY_LIMIT")
        }
        const memory = await createChannelMemory(channel, { text: texto.trim(), key: `mem-${randomUUID()}`, origin: userOrigin(actor.userId) }, client)
        await recordAudit({ companyId: scope.companyId, userId: actor.userId, authId: actor.authId, entidade: AI_MEMORY_AUDIT_ENTITY, entidadeId: memory.id, acao: "CRIAR", depois: { escopo: scope.escopo, canal: channel, texto: memory.text } })
        loggerFor({ ...(scope.companyId ? { companyId: scope.companyId } : {}), userId: actor.userId }).info({ escopo: scope.escopo }, "[ai] Memória do agente criada")
        await publish(scope)
        return { memoria: toMemoryDto(memory, await authorNames([memory])) }
    })
}

async function findMemory(scope: MemoryScopeRef, id: string) {
    const memory = await getChannelMemory(id, [channelOf(scope)])
    if (!memory) throw new DomainError(404, "Memória não encontrada")
    return memory
}

export async function updateAgentMemory(scope: MemoryScopeRef, id: string, texto: string, actor: MemoryActor): Promise<MemoryMutationResult> {
    return guarded(async () => {
        const current = await findMemory(scope, id)
        const updated = await updateChannelMemory(current.id, { text: texto.trim(), origin: userOrigin(actor.userId) })
        await recordAudit({ companyId: scope.companyId, userId: actor.userId, authId: actor.authId, entidade: AI_MEMORY_AUDIT_ENTITY, entidadeId: id, acao: "ATUALIZAR", antes: { texto: current.text }, depois: { texto: updated.text } })
        await publish(scope)
        return { memoria: toMemoryDto(updated, await authorNames([updated])) }
    })
}

export async function deleteAgentMemory(scope: MemoryScopeRef, id: string, actor: MemoryActor): Promise<void> {
    return guarded(async () => {
        const current = await findMemory(scope, id)
        await deleteChannelMemory(current.id)
        await recordAudit({ companyId: scope.companyId, userId: actor.userId, authId: actor.authId, entidade: AI_MEMORY_AUDIT_ENTITY, entidadeId: id, acao: "EXCLUIR", antes: { escopo: scope.escopo, canal: channelOf(scope), texto: current.text } })
        await publish(scope)
    })
}
