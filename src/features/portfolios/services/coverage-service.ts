import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Client } from "@/lib/db/models/Client"
import { Conversation, type IConversation } from "@/lib/db/models/Conversation"
import { PortfolioCoverage, type IPortfolioCoverage } from "@/lib/db/models/PortfolioCoverage"
import { recordAudit } from "@/lib/audit/record"
import { runAfterResponse } from "@/lib/after-response"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { clearCoverageScopeCache } from "@/lib/auth/coverage-scope"
import { SYSTEM_USER } from "@/lib/db/plugins/audit.plugin"
import { loggerFor } from "@/lib/logger"
import { brasiliaDay } from "@/features/offers/constants"
import { userDisplayNames } from "@/features/users/services/user-display-names"
import { reassignOpenLeads, type Actor } from "@/features/conversations/services/portfolio-effects"
import { handOverConversation } from "@/features/conversations/services/conversation-transfer"
import type { CoverageInput } from "../schemas"
import type { CoverageDto, CoveragePreviewDto } from "../types"
import { coverageSituation, openCoverageFilter, periodsOverlap } from "../utils/coverage"
import { assertCan, eligibleSellerScope, listPortfolioSellers, scopeCoversBranch } from "./portfolios-access"
import { publishPortfoliosChanged } from "./events"

/**
 * Cobertura temporária (issue #88): o provisório vê os clientes do titular na Minha carteira (escopo
 * `carteira`) e recebe as conversas deles pela regra da carteira. O dono NÃO muda: assumir ou vender no
 * período não tira o cliente do titular (a venda conta para quem fechou, o responsável do lead). No
 * início, as conversas e os leads em andamento que estão com o titular passam ao provisório; no fim (data
 * fim ou "Encerrar cobertura"), os que estão com o provisório voltam ao titular. Clientes de filial que o
 * provisório não atende ficam fora da cobertura.
 */

const actorOf = (ctx: CompanyContext): Actor => ({ userId: ctx.auth.userId, authId: ctx.auth.authId })
const SYSTEM_ACTOR: Actor = { userId: SYSTEM_USER }

const coverageNotFound = () => new DomainError(404, "Cobertura não encontrada")

/** Clientes do titular que o provisório atende e os que ficam fora (pela filial). */
async function coveredClients(companyId: string, titularId: string, provisorioId: string): Promise<{ inside: Types.ObjectId[]; outside: number }> {
    const [clients, scope] = await Promise.all([
        Client.find({ companyId, vendedorId: new Types.ObjectId(titularId) }).select("_id filialId").lean(),
        eligibleSellerScope(companyId, provisorioId),
    ])
    const inside: Types.ObjectId[] = []
    let outside = 0
    for (const client of clients) {
        if (scopeCoversBranch(scope, client.filialId ? String(client.filialId) : null)) inside.push(client._id as Types.ObjectId)
        else outside += 1
    }
    return { inside, outside }
}

async function assertSellersInScope(ctx: CompanyContext, ids: readonly string[]): Promise<void> {
    const sellers = new Set((await listPortfolioSellers(ctx)).map((seller) => seller.id))
    if (ids.some((id) => !sellers.has(id))) throw new DomainError(422, "Escolha vendedores das suas filiais", "SELLER_OUT_OF_SCOPE")
}

/** Coberturas ativas e agendadas cujos vendedores estão nas filiais de quem gere. */
export async function listCoverages(ctx: CompanyContext, now: Date = new Date()): Promise<CoverageDto[]> {
    await dbConnect()
    const today = brasiliaDay(now)
    const sellers = new Set((await listPortfolioSellers(ctx)).map((seller) => seller.id))
    const rows = (await PortfolioCoverage.find({ companyId: ctx.companyId, ...openCoverageFilter(today) }).sort({ inicio: 1, _id: 1 }).lean()) as IPortfolioCoverage[]
    const visible = rows.filter((row) => sellers.has(String(row.titularId)) || sellers.has(String(row.provisorioId)))
    const names = await userDisplayNames(visible.flatMap((row) => [String(row.titularId), String(row.provisorioId)]))
    return Promise.all(
        visible.map(async (row) => {
            const titularId = String(row.titularId)
            const provisorioId = String(row.provisorioId)
            const { inside, outside } = await coveredClients(ctx.companyId, titularId, provisorioId)
            return {
                id: String(row._id),
                titularId,
                titularNome: names.get(titularId) ?? "Vendedor sem acesso",
                provisorioId,
                provisorioNome: names.get(provisorioId) ?? "Vendedor sem acesso",
                inicio: row.inicio,
                fim: row.fim,
                situacao: coverageSituation(row, today),
                clientes: inside.length,
                foraDaFilial: outside,
            }
        }),
    )
}

export async function previewCoverage(ctx: CompanyContext, titularId: string, provisorioId: string): Promise<CoveragePreviewDto> {
    await dbConnect()
    assertCan(ctx, "portfolios.coverage", "Você não tem permissão para criar coberturas")
    const { inside, outside } = await coveredClients(ctx.companyId, titularId, provisorioId)
    return { clientes: inside.length, foraDaFilial: outside }
}

export async function createCoverage(ctx: CompanyContext, input: CoverageInput, now: Date = new Date()): Promise<CoverageDto> {
    await dbConnect()
    assertCan(ctx, "portfolios.coverage", "Você não tem permissão para criar coberturas")
    const today = brasiliaDay(now)
    if (input.inicio < today) throw new DomainError(422, "A data início não pode ser anterior a hoje", "COVERAGE_PAST")
    await assertSellersInScope(ctx, [input.titularId, input.provisorioId])
    const open = (await PortfolioCoverage.find({
        companyId: ctx.companyId,
        ...openCoverageFilter(today),
        $or: [{ titularId: { $in: [input.titularId, input.provisorioId] } }, { provisorioId: { $in: [input.titularId, input.provisorioId] } }],
    }).lean()) as IPortfolioCoverage[]
    const crossing = open.filter((row) => periodsOverlap(row, input))
    if (crossing.some((row) => String(row.titularId) === input.titularId)) throw new DomainError(409, "Este vendedor já tem uma cobertura nesse período", "COVERAGE_OVERLAP")
    if (crossing.length) throw new DomainError(409, "Um dos vendedores já está em outra cobertura nesse período", "COVERAGE_CHAIN")

    const created = await PortfolioCoverage.create({
        companyId: ctx.companyId,
        titularId: input.titularId,
        provisorioId: input.provisorioId,
        inicio: input.inicio,
        fim: input.fim,
        criadaPorId: ctx.auth.userId,
    })
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: "Cobertura", entidadeId: String(created._id), acao: "CRIAR", depois: { titularId: input.titularId, provisorioId: input.provisorioId, inicio: input.inicio, fim: input.fim } })
    clearCoverageScopeCache()
    // Conversas e leads passam depois da resposta, com orçamento de tempo; o que faltar a rotina retoma.
    if (input.inicio <= today) scheduleTransition("inicio", created.toObject() as IPortfolioCoverage, actorOf(ctx))
    await publishPortfoliosChanged(ctx.companyId, null, "cobertura")
    return (await listCoverages(ctx, now)).find((row) => row.id === String(created._id))!
}

/** "Encerrar cobertura" (ativa) ou cancelar (agendada): tudo volta ao titular na hora. */
export async function endCoverage(ctx: CompanyContext, id: string, now: Date = new Date()): Promise<void> {
    await dbConnect()
    assertCan(ctx, "portfolios.coverage", "Você não tem permissão para encerrar coberturas")
    if (!Types.ObjectId.isValid(id)) throw coverageNotFound()
    const today = brasiliaDay(now)
    const current = (await PortfolioCoverage.findOne({ _id: id, companyId: ctx.companyId, ...openCoverageFilter(today) }).lean()) as IPortfolioCoverage | null
    if (!current) throw coverageNotFound()
    await assertSellersInScope(ctx, [String(current.titularId)])
    const cancelada = coverageSituation(current, today) === "agendada"
    const updated = (await PortfolioCoverage.findOneAndUpdate(
        { _id: current._id, encerradaEm: null },
        { $set: { encerradaEm: now, encerradaPorId: new Types.ObjectId(ctx.auth.userId), cancelada } },
        { returnDocument: "after" },
    ).lean()) as IPortfolioCoverage | null
    if (!updated) throw coverageNotFound()
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: "Cobertura", entidadeId: id, acao: cancelada ? "CANCELAR" : "ENCERRAR", antes: { fim: current.fim }, depois: { encerradaEm: now } })
    clearCoverageScopeCache()
    if (wasStarted(updated)) scheduleTransition("fim", updated, actorOf(ctx))
    await publishPortfoliosChanged(ctx.companyId, null, "cobertura")
}

/** Tempo máximo de uma transição (requisição ou rotina); o que sobrar continua na próxima execução. */
const TRANSITION_BUDGET_MS = 40_000

/** O início já foi aplicado (por completo ou em parte): o fim precisa devolver. */
const wasStarted = (coverage: IPortfolioCoverage) => Boolean(coverage.transicoes?.iniciadaEm || coverage.transicoes?.inicioTentadoEm)

function scheduleTransition(kind: "inicio" | "fim", coverage: IPortfolioCoverage, actor: Actor): void {
    runAfterResponse(`carteira-cobertura-${kind}`, async () => {
        const deadline = Date.now() + TRANSITION_BUDGET_MS
        if (kind === "inicio") await startCoverage(coverage, actor, deadline)
        else await finishCoverage(coverage, actor, deadline)
        await publishPortfoliosChanged(String(coverage.companyId), null, "cobertura")
    })
}

export interface MoveOutcome {
    conversas: number
    falhas: number
    /** O orçamento de tempo acabou antes de terminar. */
    incompleto: boolean
}

/**
 * Passa conversas e leads em andamento de `de` para `para` nos clientes cobertos. Cada conversa e cada
 * cliente isolam o próprio erro (log + contagem); as gravações são condicionais (responsável lido), então
 * repetir é seguro.
 */
export async function moveCovered(companyId: string, clientIds: readonly Types.ObjectId[], de: string, para: string, actor: Actor, deadline = Infinity): Promise<MoveOutcome> {
    const outcome: MoveOutcome = { conversas: 0, falhas: 0, incompleto: false }
    if (!clientIds.length) return outcome
    const log = loggerFor({ companyId })
    const conversations = (await Conversation.find({ companyId, clientId: { $in: clientIds }, responsavelId: new Types.ObjectId(de) }).lean()) as IConversation[]
    for (const conversation of conversations) {
        if (Date.now() > deadline) return { ...outcome, incompleto: true }
        try {
            if (await handOverConversation(companyId, conversation, para, actor)) outcome.conversas += 1
        } catch (error) {
            outcome.falhas += 1
            log.error({ err: error, conversationId: String(conversation._id) }, "[carteira] Falha ao passar conversa na cobertura")
        }
    }
    for (const clientId of clientIds) {
        if (Date.now() > deadline) return { ...outcome, incompleto: true }
        try {
            await reassignOpenLeads(companyId, { clientId, contactId: null }, para, actor, { onlyFrom: de })
        } catch (error) {
            outcome.falhas += 1
            log.error({ err: error, clientId: String(clientId) }, "[carteira] Falha ao passar leads na cobertura")
        }
    }
    return outcome
}

/**
 * Início: o que está com o titular passa ao provisório. A marca `iniciadaEm` só é gravada quando tudo
 * passou; com falha ou sem tempo, a rotina retoma (`inicioTentadoEm` diz que o fim precisa devolver).
 * Devolve se concluiu.
 */
export async function startCoverage(coverage: IPortfolioCoverage, actor: Actor = SYSTEM_ACTOR, deadline = Infinity): Promise<boolean> {
    const current = (await PortfolioCoverage.findOne({ _id: coverage._id }).select("transicoes encerradaEm").lean()) as Pick<IPortfolioCoverage, "transicoes" | "encerradaEm"> | null
    if (!current || current.transicoes?.iniciadaEm || current.encerradaEm) return true
    await PortfolioCoverage.updateOne({ _id: coverage._id, "transicoes.inicioTentadoEm": null }, { $set: { "transicoes.inicioTentadoEm": new Date() } })
    const companyId = String(coverage.companyId)
    const titularId = String(coverage.titularId)
    const provisorioId = String(coverage.provisorioId)
    const { inside } = await coveredClients(companyId, titularId, provisorioId)
    const outcome = await moveCovered(companyId, inside, titularId, provisorioId, actor, deadline)
    const done = !outcome.falhas && !outcome.incompleto
    if (done) await PortfolioCoverage.updateOne({ _id: coverage._id, "transicoes.iniciadaEm": null }, { $set: { "transicoes.iniciadaEm": new Date() } })
    await recordAudit({ companyId, userId: actor.userId, authId: actor.authId, entidade: "Cobertura", entidadeId: String(coverage._id), acao: "EXECUTAR", depois: { transicao: "inicio", clientes: inside.length, ...outcome, concluida: done } })
    loggerFor({ companyId }).info({ coverageId: String(coverage._id), clientes: inside.length, ...outcome }, done ? "[carteira] Cobertura iniciada" : "[carteira] Início de cobertura incompleto; a rotina retoma")
    return done
}

/** Fim: o que está com o provisório volta ao titular. `finalizadaEm` só quando tudo passou. Devolve se concluiu. */
export async function finishCoverage(coverage: IPortfolioCoverage, actor: Actor = SYSTEM_ACTOR, deadline = Infinity): Promise<boolean> {
    const current = (await PortfolioCoverage.findOne({ _id: coverage._id }).select("transicoes").lean()) as Pick<IPortfolioCoverage, "transicoes"> | null
    if (!current || current.transicoes?.finalizadaEm) return true
    const companyId = String(coverage.companyId)
    const titularId = String(coverage.titularId)
    const provisorioId = String(coverage.provisorioId)
    const titularScope = await eligibleSellerScope(companyId, titularId)
    const clients = await Client.find({ companyId, vendedorId: new Types.ObjectId(titularId) }).select("_id filialId").lean()
    const back = clients.filter((client) => scopeCoversBranch(titularScope, client.filialId ? String(client.filialId) : null)).map((client) => client._id as Types.ObjectId)
    const outcome = await moveCovered(companyId, back, provisorioId, titularId, actor, deadline)
    const done = !outcome.falhas && !outcome.incompleto
    if (done) await PortfolioCoverage.updateOne({ _id: coverage._id, "transicoes.finalizadaEm": null }, { $set: { "transicoes.finalizadaEm": new Date() } })
    await recordAudit({ companyId, userId: actor.userId, authId: actor.authId, entidade: "Cobertura", entidadeId: String(coverage._id), acao: "EXECUTAR", depois: { transicao: "fim", clientes: back.length, ...outcome, concluida: done } })
    loggerFor({ companyId }).info({ coverageId: String(coverage._id), clientes: back.length, ...outcome }, done ? "[carteira] Cobertura finalizada" : "[carteira] Fim de cobertura incompleto; a rotina retoma")
    return done
}

/**
 * Rotina diária (`carteira-coberturas`): aplica as coberturas que começam hoje e devolve as que
 * terminaram, retomando as incompletas. Cada cobertura isola o próprio erro; orçamento de tempo por
 * execução. Mesmo motor no Docker e na Vercel (agendador interno).
 */
export async function runCoverageTransitions(now: Date = new Date()): Promise<string> {
    await dbConnect()
    const today = brasiliaDay(now)
    const deadline = Date.now() + TRANSITION_BUDGET_MS
    const starting = (await PortfolioCoverage.find({ encerradaEm: null, "transicoes.iniciadaEm": null, inicio: { $lte: today }, fim: { $gte: today } }).lean()) as IPortfolioCoverage[]
    const ending = (await PortfolioCoverage.find({
        "transicoes.finalizadaEm": null,
        $and: [
            { $or: [{ "transicoes.iniciadaEm": { $ne: null } }, { "transicoes.inicioTentadoEm": { $ne: null } }] },
            { $or: [{ fim: { $lt: today } }, { encerradaEm: { $ne: null } }] },
        ],
    }).lean()) as IPortfolioCoverage[]
    let started = 0
    let finished = 0
    let pending = 0
    const run = async (coverage: IPortfolioCoverage, step: typeof startCoverage) => {
        if (Date.now() > deadline) {
            pending += 1
            return false
        }
        try {
            const done = await step(coverage, SYSTEM_ACTOR, deadline)
            if (!done) pending += 1
            return done
        } catch (error) {
            pending += 1
            loggerFor({ companyId: String(coverage.companyId) }).error({ err: error, coverageId: String(coverage._id) }, "[carteira] Falha na transição da cobertura")
            return false
        }
    }
    for (const coverage of starting) if (await run(coverage, startCoverage)) started += 1
    for (const coverage of ending) if (await run(coverage, finishCoverage)) finished += 1
    if (starting.length || ending.length) {
        clearCoverageScopeCache()
        for (const companyId of new Set([...starting, ...ending].map((row) => String(row.companyId)))) await publishPortfoliosChanged(companyId, null, "cobertura")
    }
    return `Coberturas iniciadas: ${started}; finalizadas: ${finished}; pendentes: ${pending}`
}
