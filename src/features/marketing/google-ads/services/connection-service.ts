import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { decryptSecret, encryptSecret } from "@/lib/crypto/secretBox"
import { MarketingGoogleConnection, type IGoogleAction, type IMarketingGoogleConnection } from "@/lib/db/models/MarketingGoogleConnection"
import { MarketingGoogleMapping, type IMarketingGoogleMapping } from "@/lib/db/models/MarketingGoogleMapping"
import { MarketingGoogleOAuthState, type IMarketingGoogleOAuthState } from "@/lib/db/models/MarketingGoogleOAuthState"
import { DomainError, fieldDomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { recordAudit } from "@/lib/audit/record"
import type { AcaoAuditoria } from "@/lib/db/models/AuditLog"
import { loggerFor } from "@/lib/logger"
import { assertCanConfigureMarketing } from "../../services/access"
import { publishMarketingUpdated } from "../../services/events"
import { marketingPlanAvailability } from "../../services/settings-service"
import { GoogleApiError, GoogleUnknownError } from "../client"
import { GOOGLE_ADS_SCOPES, GOOGLE_PROCESSING } from "../constants"
import { authorizationUrl, digest, exchangeCode, opaque, requireApp, revokeGrant } from "../oauth"
import type { AccountsSelectData, ActionLocateData } from "../schemas"
import { discover, discoverActions, findAction } from "./discovery"
import { accessTokenOf, ConnectionUnavailable, markReconnect, TokenBusy } from "./tokens"

/** Conexões da empresa com o Google Ads (ZC-98): autorização, contas, ações e desconexão. */

const AUDIT_ENTITY = "MarketingGoogleConexao"
const notFound = () => new DomainError(404, "Conexão não encontrada")
const conflict = () => new DomainError(409, "A conexão foi alterada por outra pessoa. Recarregue e tente de novo.", "MARKETING_GOOGLE_CONFLICT")

async function findConnection(companyId: string, id: string): Promise<IMarketingGoogleConnection> {
    if (!Types.ObjectId.isValid(id)) throw notFound()
    await dbConnect()
    const doc = (await MarketingGoogleConnection.findOne({ _id: id, companyId: new Types.ObjectId(companyId) }).lean()) as IMarketingGoogleConnection | null
    if (!doc) throw notFound()
    return doc
}

export async function assertMarketingPlan(companyId: string): Promise<void> {
    const plan = await marketingPlanAvailability(companyId, new Date())
    if (!plan.available) throw new DomainError(409, plan.reason!, "MARKETING_PLAN_UNAVAILABLE")
}

async function settle(ctx: CompanyContext, connectionId: Types.ObjectId, acao: AcaoAuditoria, operacao: string, extra: Record<string, unknown> = {}): Promise<void> {
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: AUDIT_ENTITY, entidadeId: String(connectionId), acao, depois: { operacao, ...extra } })
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId, module: "marketing" }).info({ conexaoId: String(connectionId), operacao }, "[marketing] Conexão do Google Ads alterada")
    await publishMarketingUpdated(ctx.companyId)
}

/** Início da autorização. `sessao` volta num cookie só do navegador que começou; o `state` só vale junto dele. */
export async function startAuthorization(ctx: CompanyContext, conexaoId: string | null): Promise<{ url: string; sessao: string }> {
    await assertCanConfigureMarketing(ctx)
    await assertMarketingPlan(ctx.companyId)
    const { clientId, redirectUri } = await requireApp()
    const connection = conexaoId ? await findConnection(ctx.companyId, conexaoId) : null
    await dbConnect()
    const [state, verifier, sessao] = [opaque(), opaque(), opaque()]
    await MarketingGoogleOAuthState.create({
        companyId: new Types.ObjectId(ctx.companyId),
        slug: ctx.company.slug,
        userId: ctx.auth.userId,
        sessao: digest(sessao),
        hash: digest(state),
        verificador: encryptSecret(verifier),
        conexaoId: connection?._id ?? null,
        expiraEm: new Date(Date.now() + GOOGLE_PROCESSING.oauthMs),
    })
    return { url: authorizationUrl({ clientId, redirectUri, state, verifier }), sessao }
}

/** Consome a autorização pendente: uso único, mesma pessoa e mesmo navegador. `null` = não vale. */
export async function consumeState(input: { state: string; sessao: string; userId: string }): Promise<IMarketingGoogleOAuthState | null> {
    await dbConnect()
    return (await MarketingGoogleOAuthState.findOneAndDelete({ hash: digest(input.state), sessao: digest(input.sessao), userId: input.userId, expiraEm: { $gt: new Date() } }).lean()) as IMarketingGoogleOAuthState | null
}

export type AuthorizationResult = "conectado" | "permissoes" | "conta_diferente"

/** Conclui a autorização, já com a empresa e as permissões resolvidas de novo por quem chama. */
export async function finishAuthorization(ctx: CompanyContext, pending: IMarketingGoogleOAuthState, code: string): Promise<AuthorizationResult> {
    await assertCanConfigureMarketing(ctx)
    await assertMarketingPlan(ctx.companyId)
    if (String(pending.companyId) !== ctx.companyId) throw notFound()
    const tokens = await exchangeCode(code, decryptSecret(pending.verificador))
    // A pessoa pode desmarcar permissões na tela do Google; sem o acesso offline nada roda depois.
    if (!tokens.refreshToken || !tokens.titular || !GOOGLE_ADS_SCOPES.every((scope) => tokens.escopos.includes(scope))) return "permissoes"
    const companyId = new Types.ObjectId(ctx.companyId)
    const now = new Date()
    const same = (await MarketingGoogleConnection.findOne({ companyId, titularHash: tokens.titular }, "_id").lean()) as { _id: Types.ObjectId } | null
    // Reconectar com outra conta Google mudaria em silêncio por onde os vínculos enviam.
    if (pending.conexaoId && String(same?._id ?? "") !== String(pending.conexaoId)) return "conta_diferente"
    const access = { situacao: "ativa" as const, refreshToken: encryptSecret(tokens.refreshToken), accessToken: encryptSecret(tokens.accessToken), accessVenceEm: tokens.venceEm, renovandoAte: null, updatedBy: ctx.auth.userId, updatedAt: now }
    const total = same ? 0 : await MarketingGoogleConnection.countDocuments({ companyId })
    const saved = (await MarketingGoogleConnection.findOneAndUpdate(
        { companyId, titularHash: tokens.titular },
        { $set: access, $inc: { versao: 1 }, $setOnInsert: { rotulo: total === 0 ? "Conta Google" : `Conta Google ${total + 1}`, contas: [], acoes: [], atualizadaEm: null, createdBy: ctx.auth.userId, createdAt: now } },
        { upsert: true, returnDocument: "after" },
    ).lean()) as IMarketingGoogleConnection
    await settle(ctx, saved._id, same ? "ATUALIZAR" : "CRIAR", same ? "reconectar" : "conectar")
    // A conexão já vale; se a leitura das contas falhar, a pessoa atualiza pela tela.
    await refreshConnection(ctx, String(saved._id)).catch((error: unknown) => loggerFor({ companyId: ctx.companyId, module: "marketing" }).warn({ err: error }, "[marketing] Contas do Google Ads não lidas ao conectar"))
    return "conectado"
}

/** Erro do Google traduzido para quem está na tela. */
async function readingGoogle<T>(connection: IMarketingGoogleConnection, run: (token: string) => Promise<T>): Promise<T> {
    try {
        return await run(await accessTokenOf(connection.companyId, connection._id))
    } catch (error) {
        if (error instanceof ConnectionUnavailable) throw new DomainError(409, "A autorização do Google não vale mais. Reconecte a conta.", "MARKETING_GOOGLE_RECONNECT")
        if (error instanceof GoogleApiError) {
            const { status } = error.rejection
            if (status === 401) await markReconnect(connection.companyId, connection._id)
            throw new DomainError(status === 429 ? 429 : 409, status === 429 ? "O limite de consultas do Google foi atingido. Tente de novo mais tarde." : "O Google recusou o acesso. Confira se a pessoa conectada tem acesso à conta e se as APIs estão habilitadas no projeto do Google Cloud.", "MARKETING_GOOGLE_ACCESS")
        }
        if (error instanceof TokenBusy || error instanceof GoogleUnknownError) throw new DomainError(503, "O Google não respondeu. Tente de novo em instantes.", "MARKETING_GOOGLE_UNAVAILABLE")
        throw error
    }
}

/** Com `located`, só essa ação foi consultada: os vínculos das outras e a data da leitura das contas ficam como estavam. */
async function saveDiscovery(ctx: CompanyContext, connection: IMarketingGoogleConnection, found: Pick<IMarketingGoogleConnection, "contas" | "acoes">, located?: IGoogleAction): Promise<void> {
    const { _id, companyId, versao } = connection
    const saved = await MarketingGoogleConnection.updateOne({ _id, companyId, versao }, { $set: { ...(located ? { acoes: found.acoes } : { ...found, atualizadaEm: new Date() }), updatedBy: ctx.auth.userId, updatedAt: new Date() }, $inc: { versao: 1 } })
    if (saved.matchedCount === 0) throw conflict()
    // Os vínculos guardam o retrato da ação; a que sumiu passa a pedir atenção. Mudar o retrato sobe a versão: a
    // confirmação aberta antes mostrava outra coisa e deixa de valer.
    const mappings = (await MarketingGoogleMapping.find({ companyId, conexaoId: _id, ...(located ? { contaId: located.contaId, acaoId: located.acaoId } : {}) }, "-vigencias").lean()) as Array<Omit<IMarketingGoogleMapping, "vigencias">>
    for (const mapping of mappings) {
        const action = found.acoes.find((item) => item.contaId === mapping.contaId && item.acaoId === mapping.acaoId)
        const own = { _id: mapping._id, companyId, contaId: mapping.contaId, acaoId: mapping.acaoId }
        if (!action) {
            await MarketingGoogleMapping.updateOne(own, { $set: { problema: "destino_recusado" } })
            continue
        }
        const portrait = { contaNome: accountName(found.contas, action.contaId), acaoNome: action.nome, janelaDias: action.janelaDias, umaPorClique: action.umaPorClique, primaria: action.primaria }
        const changed = (Object.keys(portrait) as Array<keyof typeof portrait>).some((key) => portrait[key] !== mapping[key])
        // Localizar prova que a ação existe e serve, não os termos nem o acesso da conta.
        const solved = located ? mapping.problema === "destino_recusado" : mapping.problema !== "autoridade_ausente"
        await MarketingGoogleMapping.updateOne(own, { $set: { ...portrait, ...(solved ? { problema: null } : {}) }, ...(changed ? { $inc: { versao: 1 } } : {}) })
    }
}

/** Nome da dona da ação; a gerenciadora fora do alcance da credencial aparece pela conta que ela administra. */
export function accountName(contas: IMarketingGoogleConnection["contas"], contaId: string): string {
    const owner = contas.find((item) => item.contaId === contaId) ?? contas.find((item) => item.conversaoContaId === contaId)
    return owner?.nome || "Conta sem nome"
}

export async function refreshConnection(ctx: CompanyContext, id: string): Promise<void> {
    await assertCanConfigureMarketing(ctx)
    const connection = await findConnection(ctx.companyId, id)
    await saveDiscovery(ctx, connection, await readingGoogle(connection, (token) => discover(token, connection)))
    await settle(ctx, connection._id, "ATUALIZAR", "atualizar_contas")
}

export async function selectAccounts(ctx: CompanyContext, id: string, input: AccountsSelectData): Promise<void> {
    await assertCanConfigureMarketing(ctx)
    await assertMarketingPlan(ctx.companyId)
    const connection = await findConnection(ctx.companyId, id)
    if (connection.versao !== input.versao) throw conflict()
    const chosen = new Set(input.contas)
    if ([...chosen].some((item) => !connection.contas.some((account) => String(account._id) === item))) throw new DomainError(422, "Escolha contas desta conexão", "MARKETING_GOOGLE_ACCOUNT")
    const contas = connection.contas.map((item) => ({ ...item, selecionada: chosen.has(String(item._id)) }))
    await saveDiscovery(ctx, connection, await readingGoogle(connection, (token) => discoverActions(token, contas, connection.acoes)))
    await settle(ctx, connection._id, "ATUALIZAR", "escolher_contas", { contas: contas.filter((item) => item.selecionada).map((item) => item.nome) })
}

/** Localiza uma ação pelo ID do Google Ads, conferido lá na conta dona, e devolve o id interno. */
export async function locateAction(ctx: CompanyContext, id: string, input: ActionLocateData): Promise<string> {
    await assertCanConfigureMarketing(ctx)
    await assertMarketingPlan(ctx.companyId)
    const connection = await findConnection(ctx.companyId, id)
    const account = connection.contas.find((item) => String(item._id) === input.contaId && item.selecionada)
    if (!account) throw fieldDomainError(422, "Escolha uma conta usada nesta conexão", "MARKETING_GOOGLE_ACCOUNT", "contaId")
    const found = await readingGoogle(connection, (token) => findAction(token, account, input.acaoGoogleId, connection.acoes))
    if (found === "ausente") throw fieldDomainError(422, "Esta conta não tem uma ação com esse ID. Confira o ID e a conta.", "MARKETING_GOOGLE_ACTION", "acaoGoogleId")
    if (found === "incompativel") throw fieldDomainError(422, "Esta ação não serve: ela precisa estar ativa e ser do tipo importação de cliques.", "MARKETING_GOOGLE_ACTION", "acaoGoogleId")
    const others = connection.acoes.filter((item) => String(item._id) !== String(found._id))
    await saveDiscovery(ctx, connection, { contas: connection.contas, acoes: [...others, found].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")) }, found)
    await settle(ctx, connection._id, "ATUALIZAR", "localizar_acao", { acao: found.nome })
    return String(found._id)
}

export interface DisconnectResult {
    /** A concessão no Google continua: outra conexão usa a mesma conta, ou o Google não confirmou. */
    concessaoMantida: boolean
}

/** Desconecta aqui na hora, mesmo sem o plano. No Google a concessão é uma por conta: só cai quando ninguém mais a usa. */
export async function disconnect(ctx: CompanyContext, id: string): Promise<DisconnectResult> {
    await assertCanConfigureMarketing(ctx)
    const connection = await findConnection(ctx.companyId, id)
    const { _id, companyId, titularHash, refreshToken } = connection
    await MarketingGoogleConnection.updateOne({ _id, companyId }, { $set: { situacao: "revogada", refreshToken: null, accessToken: null, accessVenceEm: null, renovandoAte: null, updatedBy: ctx.auth.userId, updatedAt: new Date() }, $inc: { versao: 1 } })
    const shared = titularHash ? Boolean(await MarketingGoogleConnection.exists({ titularHash, _id: { $ne: _id }, refreshToken: { $ne: null } })) : true
    const revoked = refreshToken && !shared ? await revokeGrant(decryptSecret(refreshToken)) : false
    await settle(ctx, _id, "ATUALIZAR", "desconectar", { concessaoMantida: !revoked })
    return { concessaoMantida: Boolean(refreshToken) && !revoked }
}
