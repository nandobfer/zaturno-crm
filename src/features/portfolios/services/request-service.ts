import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Client } from "@/lib/db/models/Client"
import { PortfolioRequest, type IPortfolioRequest } from "@/lib/db/models/PortfolioRequest"
import { recordAudit } from "@/lib/audit/record"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { loggerFor } from "@/lib/logger"
import type { AcaoAuditoria } from "@/lib/db/models/AuditLog"
import { userDisplayNames } from "@/features/users/services/user-display-names"
import { findScopedClient } from "@/features/clients/services/client-access"
import { isEligibleSeller } from "@/features/conversations/services/seller-eligibility"
import { requestStatusLabel } from "../constants"
import type { RejectRequestInput, RequestClientInput, RequestMoreData } from "../schemas"
import type { MyRequestsDto, PortfolioRequestDto } from "../types"
import type { TransferResult } from "../utils/transfer-summary"
import { assertCan, branchInScope, managerBranches } from "./portfolios-access"
import { moveClientsTo, sellerNotEligible } from "./portfolio-transfer-service"
import { notifyRequest, publishPortfoliosChanged } from "./events"

/**
 * Pedidos de carteira (issue #88):
 * - "Pedir para minha carteira" (`clients.portfolio.request` + "Ver o Bolsão"): um cliente específico, com
 *   motivo; um pedido aguardando por cliente. O dono atual é avisado; o gerente da filial do cliente aprova
 *   (o cliente vai para quem pediu, "Pedido aprovado por {nome}") ou recusa com motivo.
 * - "Pedir mais clientes" (`clients.portfolio.request_more`): motivo, quantidade e cidades; um aguardando
 *   por vendedor. O gerente das filiais do vendedor atende atribuindo clientes do Bolsão ("Atribuído por
 *   {nome}"; o pedido fica Atendido com "{n} clientes recebidos") ou recusa com motivo.
 * Todo pedido e decisão é auditado (`PedidoCarteira`).
 */

const requestNotFound = () => new DomainError(404, "Pedido não encontrado")
const isDuplicate = (error: unknown) => (error as { code?: number } | null)?.code === 11000

async function audit(ctx: CompanyContext, id: string, acao: AcaoAuditoria, antes: Record<string, unknown> | undefined, depois: Record<string, unknown>) {
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: "PedidoCarteira", entidadeId: id, acao, antes, depois })
}

/** DTOs com nomes resolvidos (uma consulta de nomes e uma de clientes). */
export async function toRequestDtos(companyId: string, rows: readonly IPortfolioRequest[]): Promise<PortfolioRequestDto[]> {
    const names = await userDisplayNames(rows.flatMap((row) => [String(row.solicitanteId), row.donoAtualId ? String(row.donoAtualId) : null, row.decididoPorId ? String(row.decididoPorId) : null]))
    const clientIds = rows.flatMap((row) => (row.clientId ? [row.clientId] : []))
    const clients = clientIds.length ? await Client.find({ companyId, _id: { $in: clientIds } }).select("razaoSocial nomeFantasia cidade uf").lean() : []
    const clientById = new Map(clients.map((client) => [String(client._id), client]))
    return rows.map((row) => {
        const client = row.clientId ? clientById.get(String(row.clientId)) : undefined
        return {
            id: String(row._id),
            tipo: row.tipo,
            status: row.status,
            statusTexto: requestStatusLabel(row.tipo, row.status),
            solicitanteId: String(row.solicitanteId),
            solicitanteNome: names.get(String(row.solicitanteId)) ?? "Vendedor sem acesso",
            clientId: row.clientId ? String(row.clientId) : null,
            clienteNome: client ? client.nomeFantasia || client.razaoSocial : null,
            clienteCidade: client ? [client.cidade, client.uf].filter(Boolean).join("/") || null : null,
            donoAtualNome: row.donoAtualId ? (names.get(String(row.donoAtualId)) ?? null) : null,
            motivo: row.motivo,
            quantidade: row.quantidade ?? null,
            cidades: row.cidades ?? [],
            filialIds: (row.filialIds ?? []).map(String),
            motivoRecusa: row.motivoRecusa ?? null,
            decididoPorNome: row.decididoPorId ? (names.get(String(row.decididoPorId)) ?? null) : null,
            decididoEm: row.decididoEm ? new Date(row.decididoEm).toISOString() : null,
            clientesRecebidos: row.clientesRecebidos ?? 0,
            criadoEm: new Date(row.createdAt).toISOString(),
        }
    })
}

export async function requestClient(ctx: CompanyContext, input: RequestClientInput): Promise<PortfolioRequestDto> {
    await dbConnect()
    assertCan(ctx, "clients.portfolio.request", "Você não tem permissão para pedir clientes para a sua carteira")
    if (!ctx.can("conversations.bolsao")) throw new DomainError(403, "Pedir um cliente para a carteira exige Ver o Bolsão", "BOLSAO_FORBIDDEN")
    const client = await findScopedClient(ctx, input.clientId)
    const donoAtualId = client.vendedorId ? String(client.vendedorId) : null
    if (donoAtualId === ctx.auth.userId) throw new DomainError(409, "Este cliente já está na sua carteira", "ALREADY_OWNER")
    const filialId = client.filialId ? String(client.filialId) : null
    if (!(await isEligibleSeller(ctx.companyId, ctx.auth.userId, filialId))) throw new DomainError(422, "Você não pode atender clientes desta filial", "SELLER_NOT_ELIGIBLE")
    let created: IPortfolioRequest
    try {
        created = (
            await PortfolioRequest.create({
                companyId: ctx.companyId,
                tipo: "cliente",
                solicitanteId: ctx.auth.userId,
                clientId: client._id,
                donoAtualId,
                filialIds: filialId ? [filialId] : [],
                motivo: input.motivo,
            })
        ).toObject() as IPortfolioRequest
    } catch (error) {
        if (isDuplicate(error)) throw new DomainError(409, "Já existe um pedido aguardando aprovação para este cliente.", "REQUEST_PENDING")
        throw error
    }
    await audit(ctx, String(created._id), "CRIAR", undefined, { tipo: "cliente", clientId: input.clientId, donoAtualId, motivo: input.motivo })
    const [dto] = await toRequestDtos(ctx.companyId, [created])
    await notifyRequest(ctx.companyId, [donoAtualId], { requestId: dto!.id, acao: "criado", tipo: "cliente", clienteNome: dto!.clienteNome, solicitanteNome: dto!.solicitanteNome })
    await publishPortfoliosChanged(ctx.companyId, filialId, "pedido")
    return dto!
}

export async function requestMoreClients(ctx: CompanyContext, input: RequestMoreData): Promise<PortfolioRequestDto> {
    await dbConnect()
    assertCan(ctx, "clients.portfolio.request_more", "Você não tem permissão para pedir mais clientes")
    let created: IPortfolioRequest
    try {
        created = (
            await PortfolioRequest.create({
                companyId: ctx.companyId,
                tipo: "mais_clientes",
                solicitanteId: ctx.auth.userId,
                filialIds: ctx.filialIds,
                motivo: input.motivo,
                quantidade: input.quantidade ?? null,
                cidades: [...new Set(input.cidades)],
            })
        ).toObject() as IPortfolioRequest
    } catch (error) {
        if (isDuplicate(error)) throw new DomainError(409, "Você já tem um pedido aguardando resposta.", "REQUEST_PENDING")
        throw error
    }
    await audit(ctx, String(created._id), "CRIAR", undefined, { tipo: "mais_clientes", motivo: input.motivo, quantidade: input.quantidade ?? null, cidades: input.cidades })
    for (const filialId of ctx.filialIds.length ? ctx.filialIds : [null]) await publishPortfoliosChanged(ctx.companyId, filialId, "pedido")
    return (await toRequestDtos(ctx.companyId, [created]))[0]!
}

/** "Meus pedidos": os 30 mais recentes de quem está logado. */
export async function listMyRequests(ctx: CompanyContext): Promise<MyRequestsDto> {
    await dbConnect()
    const rows = (await PortfolioRequest.find({ companyId: ctx.companyId, solicitanteId: new Types.ObjectId(ctx.auth.userId) }).sort({ createdAt: -1 }).limit(30).lean()) as IPortfolioRequest[]
    return { pedidos: await toRequestDtos(ctx.companyId, rows), aguardandoMais: rows.some((row) => row.tipo === "mais_clientes" && row.status === "aguardando") }
}

/** Cidades de preferência: as do Bolsão das filiais de quem pede (só os nomes). */
export async function requestCities(ctx: CompanyContext): Promise<string[]> {
    await dbConnect()
    const filter: Record<string, unknown> = { companyId: new Types.ObjectId(ctx.companyId), vendedorId: null }
    if (ctx.filialIds.length) filter.filialId = { $in: ctx.filialIds.map((id) => new Types.ObjectId(id)) }
    const cidades = (await Client.distinct("cidade", filter)) as Array<string | null>
    return [...new Set(cidades.filter((cidade): cidade is string => Boolean(cidade?.trim())))].sort((a, b) => a.localeCompare(b, "pt-BR"))
}

/** Pedido aguardando que quem decide pode ver (alguma filial do pedido no escopo; sem filial, só a empresa toda). */
async function findDecidable(ctx: CompanyContext, id: string, statuses: readonly IPortfolioRequest["status"][] = ["aguardando"]): Promise<IPortfolioRequest> {
    assertCan(ctx, "portfolios.requests.decide", "Você não tem permissão para decidir pedidos de carteira")
    if (!Types.ObjectId.isValid(id)) throw requestNotFound()
    const request = (await PortfolioRequest.findOne({ _id: id, companyId: ctx.companyId }).lean()) as IPortfolioRequest | null
    if (!request) throw requestNotFound()
    const branches = await managerBranches(ctx)
    const filiais = (request.filialIds ?? []).map(String)
    const visible = branches === "global" || filiais.some((filialId) => branchInScope(branches, filialId))
    if (!visible) throw requestNotFound()
    if (!statuses.includes(request.status)) throw new DomainError(409, "Este pedido já foi decidido", "REQUEST_DECIDED")
    return request
}

async function decide(ctx: CompanyContext, request: IPortfolioRequest, status: IPortfolioRequest["status"], extra: Record<string, unknown>): Promise<IPortfolioRequest> {
    const updated = (await PortfolioRequest.findOneAndUpdate(
        { _id: request._id, companyId: ctx.companyId, status: request.status },
        { $set: { status, decididoPorId: new Types.ObjectId(ctx.auth.userId), decididoEm: new Date(), ...extra } },
        { returnDocument: "after" },
    ).lean()) as IPortfolioRequest | null
    if (!updated) throw new DomainError(409, "Este pedido já foi decidido", "REQUEST_DECIDED")
    return updated
}

export async function approveRequest(ctx: CompanyContext, id: string): Promise<PortfolioRequestDto> {
    await dbConnect()
    const request = await findDecidable(ctx, id)
    if (request.tipo !== "cliente" || !request.clientId) throw new DomainError(422, "Use Atender para pedidos de mais clientes", "WRONG_REQUEST_TYPE")
    const client = await Client.findOne({ _id: request.clientId, companyId: ctx.companyId }).select("_id razaoSocial filialId vendedorId").lean()
    if (!client) throw new DomainError(404, "Cliente não encontrado")
    const solicitanteId = String(request.solicitanteId)
    const result = await moveClientsTo(ctx, [client as Parameters<typeof moveClientsTo>[1][number]], solicitanteId, { evento: "pedido" })
    const skipped = result.ignorados[0]?.motivo
    if (skipped === "fora_da_filial") throw sellerNotEligible((await userDisplayNames([solicitanteId])).get(solicitanteId) ?? null)
    if (skipped === "alterado" || skipped === "erro") throw new DomainError(409, "O dono do cliente mudou. Confira e tente de novo.", "CLIENT_CHANGED")
    const updated = await decide(ctx, request, "aprovado", { clientesRecebidos: result.transferidos })
    await audit(ctx, id, "APROVAR", { status: "aguardando", vendedorId: client.vendedorId ? String(client.vendedorId) : null }, { status: "aprovado", vendedorId: solicitanteId })
    const [dto] = await toRequestDtos(ctx.companyId, [updated])
    await notifyRequest(ctx.companyId, [solicitanteId], { requestId: id, acao: "aprovado", tipo: "cliente", clienteNome: dto!.clienteNome })
    await publishPortfoliosChanged(ctx.companyId, client.filialId ? String(client.filialId) : null, "pedido")
    return dto!
}

export async function rejectRequest(ctx: CompanyContext, id: string, input: RejectRequestInput): Promise<PortfolioRequestDto> {
    await dbConnect()
    const request = await findDecidable(ctx, id)
    const updated = await decide(ctx, request, "recusado", { motivoRecusa: input.motivo })
    await audit(ctx, id, "RECUSAR", { status: "aguardando" }, { status: "recusado", motivo: input.motivo })
    const [dto] = await toRequestDtos(ctx.companyId, [updated])
    await notifyRequest(ctx.companyId, [String(request.solicitanteId)], { requestId: id, acao: "recusado", tipo: request.tipo, clienteNome: dto!.clienteNome })
    for (const filialId of request.filialIds?.length ? request.filialIds.map(String) : [null]) await publishPortfoliosChanged(ctx.companyId, filialId, "pedido")
    return dto!
}

/**
 * Atender "Pedir mais clientes" com um bloco de clientes do Bolsão (a tela manda a seleção em blocos):
 * o primeiro bloco com algum cliente atribuído marca o pedido como Atendido; os seguintes somam.
 */
export async function fulfillRequest(ctx: CompanyContext, id: string, clientIds: readonly string[]): Promise<{ pedido: PortfolioRequestDto; resultado: TransferResult }> {
    await dbConnect()
    assertCan(ctx, "portfolios.transfer", "Você não tem permissão para atribuir clientes")
    const request = await findDecidable(ctx, id, ["aguardando", "atendido"])
    if (request.tipo !== "mais_clientes") throw new DomainError(422, "Use Aprovar para pedidos de um cliente", "WRONG_REQUEST_TYPE")
    if (request.status === "atendido" && String(request.decididoPorId) !== ctx.auth.userId) throw new DomainError(409, "Este pedido já foi atendido", "REQUEST_DECIDED")
    const solicitanteId = String(request.solicitanteId)
    const scoped = await ctx.scopedFilter("portfolios.view", { filial: "filialId" })
    const clients = await Client.find({ ...scoped, vendedorId: null, _id: { $in: [...new Set(clientIds)].map((value) => new Types.ObjectId(value)) } })
        .select("_id razaoSocial filialId vendedorId")
        .lean()
    const resultado = await moveClientsTo(ctx, clients as Parameters<typeof moveClientsTo>[1], solicitanteId, { onlyUnowned: true })
    const found = new Set(clients.map((client) => String(client._id)))
    for (const clientId of new Set(clientIds)) if (!found.has(clientId)) resultado.ignorados.push({ id: clientId, motivo: "fora_do_escopo" })
    let updated = request
    if (resultado.transferidos) {
        updated =
            request.status === "aguardando"
                ? await decide(ctx, request, "atendido", { clientesRecebidos: resultado.transferidos })
                : ((await PortfolioRequest.findOneAndUpdate({ _id: request._id }, { $inc: { clientesRecebidos: resultado.transferidos } }, { returnDocument: "after" }).lean()) as IPortfolioRequest)
        await audit(ctx, id, "ATENDER", { status: request.status, clientesRecebidos: request.clientesRecebidos ?? 0 }, { status: "atendido", clientesRecebidos: updated.clientesRecebidos, clientIds: [...found] })
        await notifyRequest(ctx.companyId, [solicitanteId], { requestId: id, acao: "atendido", tipo: "mais_clientes", clientesRecebidos: updated.clientesRecebidos })
    }
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ requestId: id, transferidos: resultado.transferidos }, "[carteira] Pedido de mais clientes atendido")
    return { pedido: (await toRequestDtos(ctx.companyId, [updated]))[0]!, resultado }
}
