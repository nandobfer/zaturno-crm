import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Branch } from "@/lib/db/models/Branch"
import { Client } from "@/lib/db/models/Client"
import { Contact } from "@/lib/db/models/Contact"
import { Conversation } from "@/lib/db/models/Conversation"
import { Lead } from "@/lib/db/models/Lead"
import { createAuditContext } from "@/lib/db/plugins/audit.plugin"
import { recordAudit } from "@/lib/audit/record"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { loggerFor } from "@/lib/logger"
import { companyBranchChannel, publishCompanyEvent } from "@/lib/pusher/channels"
import type { ClientBranchChange } from "../schemas"
import type { ClientBranchChangeResult } from "../types"
import { findScopedClient } from "./client-access"

/**
 * Troca manual da filial do cliente (issue #4), com `clients.branch.edit`: o cliente precisa estar no
 * escopo de quem troca (fora dele, 404) e o destino pode ser qualquer filial ativa da empresa. Contatos,
 * leads (inclusive os fechados) e conversas vão junto; a troca entra no histórico permanente do cliente
 * (`filialHistorico`) e, a partir dela, a sincronização da fonte não mexe mais na filial. Devolve só a
 * nova filial: o cliente pode ter saído do escopo de quem trocou (a ficha dele daria 404).
 */
export async function changeClientBranch(ctx: CompanyContext, clientId: string, input: ClientBranchChange): Promise<ClientBranchChangeResult> {
    await dbConnect()
    const client = await findScopedClient(ctx, clientId)
    const de = client.filialId ? String(client.filialId) : null
    if (de === input.filialId) throw new DomainError(409, "O cliente já está nesta filial", "SAME_BRANCH")
    const branch = await Branch.findOne({ _id: input.filialId, companyId: ctx.companyId, ativa: true }).select("nome").lean()
    if (!branch) throw new DomainError(400, "Filial inexistente ou inativa nesta empresa", "INVALID_BRANCH")

    const para = new Types.ObjectId(input.filialId)
    const em = new Date()
    await Client.updateOne(
        { _id: client._id, companyId: ctx.companyId },
        {
            $set: { filialId: para },
            $push: { filialHistorico: { de: client.filialId ?? null, para, em, porId: new Types.ObjectId(ctx.auth.userId), motivo: input.motivo } },
            _auditContext: createAuditContext(ctx.auth.authId),
        },
    )
    const scope = { companyId: ctx.companyId, clientId: client._id }
    const [, leads, conversas] = await Promise.all([
        Contact.updateMany(scope, { $set: { filialId: para } }),
        Lead.updateMany(scope, { $set: { filialId: para } }),
        Conversation.updateMany(scope, { $set: { filialId: para } }),
    ])
    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: "Cliente",
        entidadeId: clientId,
        acao: "MOVER",
        antes: { filialId: de },
        depois: { filialId: input.filialId, motivo: input.motivo, leads: leads.modifiedCount, conversas: conversas.modifiedCount },
    })
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ clientId, de, para: input.filialId }, "[clients] Filial do cliente alterada")

    // Quem via o cliente pela filial antiga e quem passa a vê-lo pela nova refazem lista, funil e atendimento.
    const extraChannels = de ? [companyBranchChannel(ctx.companyId, de)] : []
    const publish = (event: string) => publishCompanyEvent({ companyId: ctx.companyId, filialId: input.filialId, event, payload: { clientId }, extraChannels })
    await publish("client-updated")
    if (leads.modifiedCount) await publish("lead-updated")
    if (conversas.modifiedCount) await publish("conversation-updated")
    return { id: clientId, filialId: input.filialId, filialNome: branch.nome }
}
