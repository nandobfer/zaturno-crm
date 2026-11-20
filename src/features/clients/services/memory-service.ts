import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { ClientMemory, type IClientMemory } from "@/lib/db/models/ClientMemory"
import { createAuditContext } from "@/lib/db/plugins/audit.plugin"
import { recordAudit } from "@/lib/audit/record"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import type { MemoryDto } from "../types"
import { checkNewMemory, MEMORY_RULE_MESSAGES } from "../utils/memories"
import { findScopedClient } from "./client-access"

/** Memórias do cliente (FR-030): remover ARQUIVA; restaurar desfaz respeitando as regras. */

export function toMemoryDto(memory: IClientMemory): MemoryDto {
    const withAudit = memory as IClientMemory & { createdAt?: Date; createdBy?: string }
    return {
        id: String(memory._id),
        texto: memory.texto,
        ativa: memory.ativa !== false,
        arquivadaEm: memory.arquivadaEm ? new Date(memory.arquivadaEm).toISOString() : null,
        criadaEm: withAudit.createdAt ? new Date(withAudit.createdAt).toISOString() : new Date(0).toISOString(),
        autor: withAudit.createdBy ?? "",
    }
}

async function activeTexts(companyId: string, clientId: Types.ObjectId, exceptId?: Types.ObjectId): Promise<string[]> {
    const filter: Record<string, unknown> = { companyId, clientId, ativa: true }
    if (exceptId) filter._id = { $ne: exceptId }
    const rows = await ClientMemory.find(filter).select("texto").lean()
    return rows.map((row) => row.texto)
}

async function listMemories(companyId: string, clientId: Types.ObjectId): Promise<MemoryDto[]> {
    const rows = await ClientMemory.find({ companyId, clientId }).sort({ ativa: -1, createdAt: -1 }).limit(30).lean()
    return rows.map(toMemoryDto)
}

function assertRule(texto: string, existing: string[]) {
    const violation = checkNewMemory(texto, existing)
    if (violation) throw new DomainError(violation === "limite" ? 409 : 400, MEMORY_RULE_MESSAGES[violation], `MEMORY_${violation.toUpperCase()}`)
}

export async function addMemory(ctx: CompanyContext, clientId: string, texto: string): Promise<MemoryDto[]> {
    await dbConnect()
    const client = await findScopedClient(ctx, clientId)
    assertRule(texto, await activeTexts(ctx.companyId, client._id))
    const memory = new ClientMemory({ companyId: ctx.companyId, clientId: client._id, texto: texto.trim() })
    memory.set("_auditContext", createAuditContext(ctx.auth.userId))
    await memory.save()
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: "MemoriaCliente", entidadeId: String(memory._id), acao: "CRIAR", depois: { clientId, texto: memory.texto } })
    return listMemories(ctx.companyId, client._id)
}

async function findMemory(companyId: string, clientId: Types.ObjectId, memoryId: string): Promise<IClientMemory> {
    if (!Types.ObjectId.isValid(memoryId)) throw new DomainError(404, "Memória não encontrada")
    const memory = await ClientMemory.findOne({ _id: memoryId, companyId, clientId }).lean()
    if (!memory) throw new DomainError(404, "Memória não encontrada")
    return memory as IClientMemory
}

export async function archiveMemory(ctx: CompanyContext, clientId: string, memoryId: string): Promise<MemoryDto[]> {
    await dbConnect()
    const client = await findScopedClient(ctx, clientId)
    const memory = await findMemory(ctx.companyId, client._id, memoryId)
    if (memory.ativa !== false) {
        await ClientMemory.updateOne({ _id: memory._id }, { $set: { ativa: false, arquivadaEm: new Date() }, _auditContext: createAuditContext(ctx.auth.userId) })
        await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: "MemoriaCliente", entidadeId: memoryId, acao: "EXCLUIR", antes: { ativa: true }, depois: { ativa: false } })
    }
    return listMemories(ctx.companyId, client._id)
}

export async function restoreMemory(ctx: CompanyContext, clientId: string, memoryId: string): Promise<MemoryDto[]> {
    await dbConnect()
    const client = await findScopedClient(ctx, clientId)
    const memory = await findMemory(ctx.companyId, client._id, memoryId)
    if (memory.ativa === false) {
        assertRule(memory.texto, await activeTexts(ctx.companyId, client._id, memory._id))
        await ClientMemory.updateOne({ _id: memory._id }, { $set: { ativa: true, arquivadaEm: null }, _auditContext: createAuditContext(ctx.auth.userId) })
        await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: "MemoriaCliente", entidadeId: memoryId, acao: "ATUALIZAR", antes: { ativa: false }, depois: { ativa: true } })
    }
    return listMemories(ctx.companyId, client._id)
}
