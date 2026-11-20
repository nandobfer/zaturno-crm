import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Client } from "@/lib/db/models/Client"
import { Conversation, type IConversation } from "@/lib/db/models/Conversation"
import { recordAudit } from "@/lib/audit/record"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { loggerFor } from "@/lib/logger"
import { userDisplayNames } from "@/features/users/services/user-display-names"
import { reassignOpenLeads, setClientSeller, type Actor } from "@/features/conversations/services/portfolio-effects"
import { handOverConversation } from "@/features/conversations/services/conversation-transfer"
import { evaluateConversationOwner } from "@/features/conversations/services/conversation-assignment"
import type { PortfolioEvent } from "@/features/clients/utils/client-portfolio-history"
import type { TransferInput, TransferPreviewInput } from "../schemas"
import type { TransferPreviewDto } from "../types"
import type { TransferOrigin, TransferResult } from "../utils/transfer-summary"
import { assertCan, eligibleSellerScope, portfoliosClientScope, scopeCoversBranch } from "./portfolios-access"
import { publishPortfoliosChanged } from "./events"

/**
 * Transferência em lote (issue #88): os clientes passam ao novo dono e as conversas e os leads em
 * andamento deles também. Cliente de filial em que o destino não pode atender fica de fora. Sem dono
 * antes → "Atribuído por {nome}"; com dono → "Transferido por {nome}"; aprovação de pedido → "Pedido
 * aprovado por {nome}". Cada troca entra no Histórico da carteira (`setClientSeller`).
 */

type ClientRow = { _id: Types.ObjectId; razaoSocial: string; filialId: Types.ObjectId | null; vendedorId: Types.ObjectId | null }

const actorOf = (ctx: CompanyContext): Actor => ({ userId: ctx.auth.userId, authId: ctx.auth.authId })

export const sellerNotEligible = (nome: string | null) =>
    new DomainError(422, `${nome ?? "Este vendedor"} não pode atender clientes desta filial. Escolha outro.`, "SELLER_NOT_ELIGIBLE")

/** Conversas do cliente passam ao novo dono: com responsável → transferidas; sem → regra da carteira. */
export async function moveClientConversations(companyId: string, clientId: Types.ObjectId, paraId: string, actor: Actor): Promise<number> {
    const conversations = (await Conversation.find({ companyId, clientId }).lean()) as IConversation[]
    let moved = 0
    for (const conversation of conversations) {
        if (conversation.responsavelId) {
            if (await handOverConversation(companyId, conversation, paraId, actor)) moved += 1
        } else if ((await evaluateConversationOwner(conversation, { origem: "carteira" })) === "atribuida") {
            moved += 1
        }
    }
    return moved
}

interface MoveOptions {
    /** Evento fixo (aprovação de pedido); sem ele, `atribuicao` (sem dono) ou `transferencia`. */
    evento?: PortfolioEvent
    /** Só clientes sem dono (atender "Pedir mais clientes"). */
    onlyUnowned?: boolean
}

/** Núcleo: aplica a troca de dono a clientes já lidos do escopo. */
export async function moveClientsTo(ctx: CompanyContext, clients: readonly ClientRow[], paraId: string, options: MoveOptions = {}): Promise<TransferResult> {
    const scope = await eligibleSellerScope(ctx.companyId, paraId)
    const actor = actorOf(ctx)
    const result: TransferResult = { transferidos: 0, conversas: 0, ignorados: [] }
    const changedBranches = new Set<string | null>()
    for (const client of clients) {
        const id = String(client._id)
        const before = client.vendedorId ? String(client.vendedorId) : null
        if (before === paraId) {
            result.ignorados.push({ id, motivo: "ja_e_do_destino" })
            continue
        }
        if (options.onlyUnowned && before) {
            result.ignorados.push({ id, motivo: "alterado" })
            continue
        }
        const filialId = client.filialId ? String(client.filialId) : null
        if (!scopeCoversBranch(scope, filialId)) {
            result.ignorados.push({ id, motivo: "fora_da_filial" })
            continue
        }
        try {
            const evento = options.evento ?? (before ? "transferencia" : "atribuicao")
            if (!(await setClientSeller(ctx.companyId, client._id, paraId, actor, evento))) {
                result.ignorados.push({ id, motivo: "alterado" })
                continue
            }
            await reassignOpenLeads(ctx.companyId, { clientId: client._id, contactId: null }, paraId, actor)
            result.conversas += await moveClientConversations(ctx.companyId, client._id, paraId, actor)
            result.transferidos += 1
            changedBranches.add(filialId)
        } catch (error) {
            loggerFor({ companyId: ctx.companyId }).error({ err: error, clientId: id }, "[carteira] Falha ao transferir cliente")
            result.ignorados.push({ id, motivo: "erro" })
        }
    }
    for (const filialId of changedBranches) await publishPortfoliosChanged(ctx.companyId, filialId, "transferencia")
    return result
}

async function scopedClients(ctx: CompanyContext, ids: readonly string[]): Promise<ClientRow[]> {
    const unique = [...new Set(ids)].map((id) => new Types.ObjectId(id))
    return (await Client.find({ ...(await portfoliosClientScope(ctx)), _id: { $in: unique } })
        .select("_id razaoSocial filialId vendedorId")
        .lean()) as ClientRow[]
}

/** Um bloco da transferência (até `PORTFOLIO_BATCH_MAX`); a tela envia a seleção em blocos. */
export async function transferClients(ctx: CompanyContext, input: TransferInput): Promise<TransferResult> {
    await dbConnect()
    assertCan(ctx, "portfolios.transfer", "Você não tem permissão para transferir clientes")
    const clients = await scopedClients(ctx, input.clientIds)
    const found = new Set(clients.map((client) => String(client._id)))
    const result = await moveClientsTo(ctx, clients, input.paraId)
    for (const id of new Set(input.clientIds)) if (!found.has(id)) result.ignorados.push({ id, motivo: "fora_do_escopo" })
    const paraNome = (await userDisplayNames([input.paraId])).get(input.paraId) ?? null
    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: "Carteira",
        entidadeId: input.paraId,
        acao: "TRANSFERIR",
        depois: { paraId: input.paraId, paraNome, selecionados: input.clientIds.length, transferidos: result.transferidos, conversas: result.conversas, ignorados: result.ignorados.length },
    })
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ paraId: input.paraId, transferidos: result.transferidos, ignorados: result.ignorados.length }, "[carteira] Transferência em lote")
    return result
}

/** Prévia da confirmação: quantos vão, de quem saem e quantos ficam de fora pela filial. */
export async function previewTransfer(ctx: CompanyContext, input: TransferPreviewInput): Promise<TransferPreviewDto> {
    await dbConnect()
    assertCan(ctx, "portfolios.transfer", "Você não tem permissão para transferir clientes")
    const clients = await scopedClients(ctx, input.clientIds)
    const scope = await eligibleSellerScope(ctx.companyId, input.paraId)
    let foraDaFilial = 0
    let jaDoDestino = 0
    const byOrigin = new Map<string | null, number>()
    for (const client of clients) {
        const vendedorId = client.vendedorId ? String(client.vendedorId) : null
        if (vendedorId === input.paraId) {
            jaDoDestino += 1
            continue
        }
        if (!scopeCoversBranch(scope, client.filialId ? String(client.filialId) : null)) {
            foraDaFilial += 1
            continue
        }
        byOrigin.set(vendedorId, (byOrigin.get(vendedorId) ?? 0) + 1)
    }
    const names = await userDisplayNames([input.paraId, ...[...byOrigin.keys()]])
    const origens: TransferOrigin[] = [...byOrigin].map(([id, total]) => ({ id, nome: id ? (names.get(id) ?? "Vendedor sem acesso") : "Bolsão", total })).sort((a, b) => b.total - a.total)
    return {
        selecionados: input.clientIds.length,
        elegiveis: origens.reduce((sum, item) => sum + item.total, 0),
        foraDaFilial,
        jaDoDestino,
        foraDoEscopo: input.clientIds.length - clients.length,
        origens,
        paraNome: names.get(input.paraId) ?? "o vendedor",
        destinoElegivel: scope !== null,
    }
}
