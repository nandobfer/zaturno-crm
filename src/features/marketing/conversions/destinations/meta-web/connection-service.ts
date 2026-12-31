import { Types, type ClientSession } from "mongoose"
import { dbConnect } from "@/lib/db"
import { inTransaction } from "@/lib/db/transaction"
import { MarketingEventDefinition, type IMarketingEventDefinition } from "@/lib/db/models/MarketingEventDefinition"
import { MarketingForm, type IMarketingForm } from "@/lib/db/models/MarketingForm"
import { MarketingMetaWebConnection, type IMarketingMetaWebConnection } from "@/lib/db/models/MarketingMetaWebConnection"
import { MarketingSettings } from "@/lib/db/models/MarketingSettings"
import { MarketingSite, type IMarketingSite } from "@/lib/db/models/MarketingSite"
import { DomainError, fieldDomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { recordAudit, type RecordAuditInput } from "@/lib/audit/record"
import { loggerFor } from "@/lib/logger"
import { assertCanConfigureMarketing, assertCanManageSends, assertCanReadSettings } from "../../../services/access"
import { publishMarketingUpdated } from "../../../services/events"
import { marketingPlanAvailability } from "../../../services/settings-service"
import { marketingAvailability } from "../../services/availability"
import { flushActivationAudits, stageActivationAudit } from "../../services/activation-audit"
import { awaitDepartures } from "../../services/meta-departure"
import { formReference } from "../../utils/form-reference"
import { ruleSummary } from "../../utils/rule-summary"
import { activationNotConfirmed, activeMappings, assertRevision, connectionConflict, isDuplicated, nextMappings, sealCredential, usableProof } from "../meta/connection-rules"
import { ATTENTION_LABELS, PURCHASE_EVENT, SUGGESTED_EVENT, type WebCheckKey } from "./constants"
import { isCompatible, nextReach, sharedFacts } from "./mapping"
import type { WebConnectionCreateData, WebConnectionUpdateData } from "./schemas"
import type { MetaWebConnectionDto, MetaWebOptionsDto } from "./types"

/**
 * Vínculos da empresa com a Meta Ads para sites e eventos do CRM (ZC-99). A credencial é própria e nunca volta. Só
 * `activateConnection` liga a transmissão: trocar ativos ou a credencial pausa e exige verificar de novo.
 */

type Connection = IMarketingMetaWebConnection
type SiteRow = Pick<IMarketingSite, "_id" | "nome" | "ativo">

const AUDIT_ENTITY = "MarketingMetaWeb"

export async function findConnection(companyId: string, id: string): Promise<Connection> {
    const notFound = () => new DomainError(404, "Vínculo não encontrado")
    if (!Types.ObjectId.isValid(id)) throw notFound()
    await dbConnect()
    const doc = (await MarketingMetaWebConnection.findOne({ _id: id, companyId: new Types.ObjectId(companyId) }).lean()) as Connection | null
    if (!doc) throw notFound()
    return doc
}

/** Para qualquer mudança: um vínculo revogado não volta. */
export async function findUsable(companyId: string, id: string): Promise<Connection> {
    const doc = await findConnection(companyId, id)
    if (doc.modo === "revogado") throw new DomainError(409, "Este vínculo foi revogado. Cadastre outro.", "META_CONNECTION_REVOKED")
    return doc
}

async function definitionsOf(companyId: string): Promise<IMarketingEventDefinition[]> {
    return (await MarketingEventDefinition.find({ companyId: new Types.ObjectId(companyId) }).sort({ createdAt: 1, _id: 1 }).lean()) as IMarketingEventDefinition[]
}

async function sitesOf(companyId: string): Promise<SiteRow[]> {
    return (await MarketingSite.find({ companyId: new Types.ObjectId(companyId) }, "nome ativo").sort({ nome: 1, _id: 1 }).lean()) as SiteRow[]
}

async function unavailable(companyId: string): Promise<string | null> {
    const { impedimento, finalidades } = await marketingAvailability(companyId, new Date())
    if (impedimento) return impedimento === "plano_indisponivel" ? "O plano da empresa não inclui Marketing." : "Ligue o Marketing em Geral."
    return finalidades.includes("compartilhamento") ? null : "Habilite o compartilhamento com plataformas de anúncios em Geral."
}

interface Surroundings {
    definitions: ReadonlyMap<string, Pick<IMarketingEventDefinition, "nome" | "ativo" | "acontecimento" | "referencia">>
    connections: readonly Connection[]
    /** Site de cada formulário usado numa regra, pela referência. */
    formSites: ReadonlyMap<string, string>
    indisponivel: string | null
}

/** Outros vínculos que receberiam os mesmos fatos que este, transmitindo como está aqui. */
function conflictMessages(doc: Connection, { definitions, connections, formSites }: Surroundings): string[] {
    const isOther = (item: Connection) => String(item._id) !== String(doc._id)
    const shared = sharedFacts([{ ...doc, modo: "transmissao" }, ...connections.filter(isOther)], definitions, formSites).filter((fact) => !fact.connections.every(isOther))
    const others = (semSite: boolean) => [...new Set(shared.filter((fact) => fact.semSite === semSite).flatMap((fact) => fact.connections.filter(isOther).map((item) => `“${item.nome}”`)))]
    const same = others(false)
    const siteless = others(true)
    return [
        ...(same.length > 0 ? [`Os mesmos eventos já são transmitidos por ${same.join(", ")}. Deixe cada evento em um só vínculo.`] : []),
        ...(siteless.length > 0 ? [`Resultados de leads sem site de origem já vão para ${siteless.join(", ")}. Deixe só um vínculo recebendo esses resultados.`] : []),
    ]
}

/** O que falta para transmitir. */
export function activationPending(doc: Connection, around: Surroundings): string[] {
    const { definitions, indisponivel } = around
    const mapped = activeMappings(doc.mapeamentos)
    const usesForm = mapped.some((item) => definitions.get(String(item.definitionId))?.acontecimento === "submissao_site")
    return [
        ...(indisponivel ? [indisponivel] : []),
        ...(doc.atencao ? [ATTENTION_LABELS[doc.atencao.codigo]] : []),
        ...(doc.verificacao?.aprovada ? [] : ["Verifique o vínculo com a Meta e confirme todos os itens."]),
        ...(mapped.length > 0 ? [] : ["Ligue ao menos um evento comercial."]),
        ...(usesForm && doc.siteIds.length === 0 ? ["Escolha os sites que enviam os formulários."] : []),
        ...(doc.pixel.modo === "existente" && doc.pixel.pixelId !== doc.datasetId ? ["O Pixel do site precisa ser o mesmo conjunto de dados do vínculo."] : []),
        ...conflictMessages(doc, around),
    ]
}

function toDto(doc: Connection, sites: ReadonlyMap<string, SiteRow>, around: Surroundings): MetaWebConnectionDto {
    return {
        id: String(doc._id),
        nome: doc.nome,
        contaAnuncios: doc.contaAnuncios,
        empresaMetaId: doc.empresaMetaId,
        datasetId: doc.datasetId,
        credencialConfigurada: Boolean(doc.credencial),
        credencialEm: doc.credencialEm.toISOString(),
        sites: doc.siteIds.map((id) => ({ id: String(id), nome: sites.get(String(id))?.nome ?? "Site removido", ativo: Boolean(sites.get(String(id))?.ativo) })),
        semSite: doc.siteIds.length === 0 || Boolean(doc.semSite),
        pixel: { modo: doc.pixel.modo, pixelId: doc.pixel.pixelId },
        modo: doc.modo,
        ativadaEm: doc.ativadaEm?.toISOString() ?? null,
        atencao: doc.atencao && { codigo: doc.atencao.codigo, texto: ATTENTION_LABELS[doc.atencao.codigo], em: doc.atencao.em.toISOString() },
        verificacao: doc.verificacao && { em: doc.verificacao.em.toISOString(), aprovada: doc.verificacao.aprovada, itens: doc.verificacao.itens.map(({ chave, resultado }) => ({ chave: chave as WebCheckKey, resultado })) },
        ultimoTeste: doc.ultimoTeste && { em: doc.ultimoTeste.em.toISOString(), resultado: doc.ultimoTeste.resultado },
        mapeamentos: activeMappings(doc.mapeamentos).map((item) => {
            const definition = around.definitions.get(String(item.definitionId))
            return { eventoMeta: item.eventoMeta, eventoId: String(item.definitionId), eventoNome: definition?.nome ?? "Evento removido", ativo: Boolean(definition?.ativo), formulario: definition?.acontecimento === "submissao_site" ? definition.referencia : null }
        }),
        pendencias: doc.modo === "revogado" ? [] : activationPending(doc, around),
        revisao: doc.revisao,
        atualizadoEm: doc.updatedAt.toISOString(),
    }
}

async function formSitesOf(companyId: string, definitions: readonly IMarketingEventDefinition[]): Promise<Map<string, string>> {
    const ids = definitions.flatMap(({ acontecimento, referencia }) => (acontecimento === "submissao_site" && referencia?.startsWith(formReference("")) ? [referencia.slice(formReference("").length)] : []))
    if (ids.length === 0) return new Map()
    const forms = (await MarketingForm.find({ companyId: new Types.ObjectId(companyId), _id: { $in: ids } }, "siteId").lean()) as Array<Pick<IMarketingForm, "_id" | "siteId">>
    return new Map(forms.map((form) => [formReference(form._id), String(form.siteId)]))
}

async function surroundingsOf(companyId: string, session?: ClientSession): Promise<{ around: Surroundings; sites: Map<string, SiteRow> }> {
    const [definitions, sites, indisponivel, connections] = await Promise.all([
        definitionsOf(companyId),
        sitesOf(companyId),
        unavailable(companyId),
        MarketingMetaWebConnection.find({ companyId: new Types.ObjectId(companyId) }, null, { session }).sort({ createdAt: 1, _id: 1 }).lean() as unknown as Promise<Connection[]>,
    ])
    return {
        around: { definitions: new Map(definitions.map((item) => [String(item._id), item])), connections, formSites: await formSitesOf(companyId, definitions), indisponivel },
        sites: new Map(sites.map((site) => [String(site._id), site])),
    }
}

async function present(companyId: string, only?: Connection, session?: ClientSession): Promise<MetaWebConnectionDto[]> {
    const { around, sites } = await surroundingsOf(companyId, session)
    return (only ? [only] : around.connections).map((doc) => toDto(doc, sites, around))
}

export const presentConnection = async (doc: Connection, session?: ClientSession): Promise<MetaWebConnectionDto> => (await present(String(doc.companyId), doc, session))[0]!

export async function listConnections(ctx: CompanyContext): Promise<MetaWebConnectionDto[]> {
    assertCanReadSettings(ctx)
    await dbConnect()
    return present(ctx.companyId)
}

export async function getConnection(ctx: CompanyContext, id: string): Promise<MetaWebConnectionDto> {
    assertCanReadSettings(ctx)
    return presentConnection(await findConnection(ctx.companyId, id))
}

export async function getConnectionOptions(ctx: CompanyContext): Promise<MetaWebOptionsDto> {
    assertCanReadSettings(ctx)
    await dbConnect()
    const [sites, definitions] = await Promise.all([sitesOf(ctx.companyId), definitionsOf(ctx.companyId)])
    return {
        sites: sites.map((site) => ({ id: String(site._id), nome: site.nome, ativo: site.ativo })),
        eventos: definitions.map((item) => ({
            id: String(item._id),
            nome: item.nome,
            resumo: ruleSummary(item.acontecimento, null),
            sugestao: SUGGESTED_EVENT[item.acontecimento],
            compra: item.acontecimento === "venda",
            formulario: item.acontecimento === "submissao_site",
            ativo: item.ativo,
        })),
    }
}

/** Sites e eventos precisam ser desta empresa. A compatibilidade é pelo acontecimento, nunca pelo nome do evento. */
async function assertReferences(companyId: string, { siteIds, mapeamentos }: Pick<WebConnectionUpdateData, "siteIds" | "mapeamentos">): Promise<void> {
    const [sites, definitions] = await Promise.all([sitesOf(companyId), definitionsOf(companyId)])
    const known = new Set(sites.map((site) => String(site._id)))
    if (siteIds.some((id) => !known.has(id))) throw fieldDomainError(422, "Site não encontrado.", "META_SITE_NOT_FOUND", "siteIds")
    const byId = new Map(definitions.map((item) => [String(item._id), item]))
    mapeamentos.forEach((item, index) => {
        const definition = byId.get(item.eventoId)
        if (!definition) throw fieldDomainError(422, "Evento não encontrado.", "META_EVENT_NOT_FOUND", `mapeamentos.${index}.eventoId`)
        if (isCompatible(definition.acontecimento, item.eventoMeta)) return
        const message = definition.acontecimento === "venda" ? `“${definition.nome}” é uma venda: use ${PURCHASE_EVENT}.` : `${PURCHASE_EVENT} só pode ser usado em vendas.`
        throw fieldDomainError(422, message, "META_EVENT_INCOMPATIBLE", `mapeamentos.${index}.eventoMeta`)
    })
}

/** Sem a credencial: só quando ela mudou. */
const auditView = (doc: Connection) => ({
    nome: doc.nome,
    contaAnuncios: doc.contaAnuncios,
    empresaMetaId: doc.empresaMetaId,
    datasetId: doc.datasetId,
    siteIds: doc.siteIds.map(String),
    semSite: doc.siteIds.length === 0 || Boolean(doc.semSite),
    pixel: doc.pixel,
    modo: doc.modo,
    atencao: doc.atencao?.codigo ?? null,
    verificacaoAprovada: doc.verificacao?.aprovada ?? null,
    credencialEm: doc.credencialEm,
    mapeamentos: activeMappings(doc.mapeamentos).map((item) => ({ eventoMeta: item.eventoMeta, eventoId: String(item.definitionId) })),
})

const auditOf = (ctx: CompanyContext, before: Connection | null, after: Connection, operacao: string): RecordAuditInput => ({
    companyId: ctx.companyId,
    userId: ctx.auth.userId,
    authId: ctx.auth.authId,
    entidade: AUDIT_ENTITY,
    entidadeId: String(after._id),
    acao: before ? "ATUALIZAR" : "CRIAR",
    ...(before ? { antes: auditView(before) } : {}),
    depois: { ...auditView(after), operacao },
})

export async function settleConnection(ctx: CompanyContext, before: Connection | null, after: Connection, operacao: string): Promise<MetaWebConnectionDto> {
    await recordAudit(auditOf(ctx, before, after, operacao))
    return announce(ctx, before, after, operacao)
}

/** Depois de gravada e auditada: registro, espera das chamadas em curso e aviso às telas. */
async function announce(ctx: CompanyContext, before: Connection | null, after: Connection, operacao: string): Promise<MetaWebConnectionDto> {
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId, module: "marketing" }).info({ conexaoId: String(after._id), operacao, modo: after.modo }, "[marketing] Vínculo da Meta Ads alterado")
    // Pausa, edição, reconexão e revogação só concluem depois das chamadas que a revisão anterior já tinha autorizado.
    if (before) await awaitDepartures(after.companyId, { conexaoId: after._id })
    await publishMarketingUpdated(ctx.companyId)
    return presentConnection(after)
}

const duplicated = () => new DomainError(409, "Já existe um vínculo com esta conta e este conjunto de dados.", "META_CONNECTION_DUPLICATED")

/**
 * O que muda quem recebe os fatos roda um por vez na empresa: toda execução escreve na configuração de Marketing, então
 * duas ao mesmo tempo disputam e a segunda relê os vínculos já com a primeira gravada.
 * `now` é lido depois dessa disputa, a cada repetição: a vigência que começa aqui nunca é anterior à que a outra encerrou.
 */
function inRouting<T>(companyId: string, run: (now: Date, session?: ClientSession) => Promise<T>): Promise<T> {
    return inTransaction(async (session) => {
        await MarketingSettings.updateOne({ companyId: new Types.ObjectId(companyId) }, { $inc: { usos: 1 } }, { session })
        return run(new Date(), session)
    })
}

/** Grava sobre a revisão lida. `prova` = a confirmação que esta gravação consome. */
export async function saveConnection(ctx: CompanyContext, before: Connection, change: Partial<Connection>, prova: string | null = null, session?: ClientSession): Promise<Connection> {
    try {
        const saved = (await MarketingMetaWebConnection.findOneAndUpdate(
            { _id: before._id, companyId: before.companyId, revisao: before.revisao, ...(prova ? usableProof(prova, before.revisao) : {}) },
            { $set: { ...change, updatedBy: ctx.auth.userId, updatedAt: new Date() }, $inc: { revisao: 1 } },
            { returnDocument: "after", session },
        ).lean()) as Connection | null
        if (saved) return saved
        if (prova) await refuseProof(before)
        throw connectionConflict()
    } catch (error) {
        if (isDuplicated(error)) throw duplicated()
        throw error
    }
}

/** Zero correspondências: o vínculo mudou (409) ou a confirmação venceu ou já foi usada (403). */
async function refuseProof({ _id, companyId, revisao }: Connection): Promise<never> {
    assertRevision(await findConnection(String(companyId), String(_id)), revisao)
    throw activationNotConfirmed()
}

async function assertPlan(companyId: string): Promise<void> {
    const plan = await marketingPlanAvailability(companyId)
    if (!plan.available) throw new DomainError(409, plan.reason!, "MARKETING_PLAN_UNAVAILABLE")
}

const assetsOf = ({ contaAnuncios, empresaMetaId, datasetId, pixel }: Pick<Connection, "contaAnuncios" | "empresaMetaId" | "datasetId" | "pixel">) => JSON.stringify([contaAnuncios, empresaMetaId, datasetId, pixel.modo, pixel.pixelId])

export async function createConnection(ctx: CompanyContext, input: WebConnectionCreateData, now = new Date()): Promise<MetaWebConnectionDto> {
    await assertCanConfigureMarketing(ctx)
    await dbConnect()
    await assertPlan(ctx.companyId)
    await assertReferences(ctx.companyId, input)
    const { nome, contaAnuncios, empresaMetaId, datasetId, pixel } = input
    const siteIds = input.siteIds.map((id) => new Types.ObjectId(id))
    const doc: Connection = {
        _id: new Types.ObjectId(),
        companyId: new Types.ObjectId(ctx.companyId),
        nome,
        contaAnuncios,
        empresaMetaId,
        datasetId,
        credencial: sealCredential(input.credencial),
        credencialEm: now,
        siteIds,
        semSite: input.semSite,
        alcance: nextReach(null, { siteIds, semSite: input.semSite }, now),
        pixel,
        modo: "simulacao",
        ativadaEm: null,
        atencao: null,
        verificacao: null,
        ultimoTeste: null,
        mapeamentos: nextMappings([], input.mapeamentos, now),
        usadaEm: null,
        confirmacaoAtivacao: null,
        revisao: 1,
        createdBy: ctx.auth.userId,
        updatedBy: ctx.auth.userId,
        createdAt: now,
        updatedAt: now,
    }
    try {
        await MarketingMetaWebConnection.create(doc)
    } catch (error) {
        if (isDuplicated(error)) throw duplicated()
        throw error
    }
    return settleConnection(ctx, null, doc, "cadastro")
}

/** Depois de trocar ativo ou credencial, só volta a transmitir com verificação e ativação novas. */
const suspended = (doc: Connection): Partial<Connection> => ({ verificacao: null, ultimoTeste: null, ...(doc.modo === "transmissao" ? { modo: "pausado" as const, ativadaEm: null } : {}) })

export async function updateConnection(ctx: CompanyContext, id: string, input: WebConnectionUpdateData): Promise<MetaWebConnectionDto> {
    await assertCanConfigureMarketing(ctx)
    const before = await findUsable(ctx.companyId, id)
    assertRevision(before, input.revisao)
    await assertPlan(ctx.companyId)
    await assertReferences(ctx.companyId, input)
    const { nome, contaAnuncios, empresaMetaId, datasetId, pixel } = input
    const siteIds = input.siteIds.map((site) => new Types.ObjectId(site))
    const moved = assetsOf(before) !== assetsOf(input)
    const after = await inRouting(ctx.companyId, async (now, session) => {
        const alcance = nextReach(before, { siteIds, semSite: input.semSite }, now)
        const change: Partial<Connection> = { nome, contaAnuncios, empresaMetaId, datasetId, pixel, siteIds, semSite: input.semSite, alcance, mapeamentos: nextMappings(before.mapeamentos, input.mapeamentos, now) }
        if (before.modo === "transmissao" && !moved) await assertStillReady({ ...before, ...change }, session)
        return saveConnection(ctx, before, { ...change, ...(moved ? suspended(before) : {}) }, null, session)
    })
    return settleConnection(ctx, before, after, "configuracao")
}

/** Um vínculo transmitindo não pode ficar com eventos sem site nem repetidos em outro vínculo. */
async function assertStillReady(next: Connection, session?: ClientSession): Promise<void> {
    const pendencias = (await presentConnection({ ...next, atencao: null }, session)).pendencias
    if (pendencias.length > 0) throw new DomainError(422, `${pendencias.join(" ")} Pause o vínculo se quiser salvar assim.`, "META_CONNECTION_PENDING", { pendencias })
}

export async function reconnectConnection(ctx: CompanyContext, id: string, input: { revisao: number; credencial: string }, now = new Date()): Promise<MetaWebConnectionDto> {
    await assertCanConfigureMarketing(ctx)
    const before = await findUsable(ctx.companyId, id)
    assertRevision(before, input.revisao)
    const after = await saveConnection(ctx, before, { credencial: sealCredential(input.credencial), credencialEm: now, atencao: null, ...suspended(before) })
    return settleConnection(ctx, before, after, "reconexao")
}

/** A única porta para transmitir. Vale para os fatos a partir de agora. `prova` vem de `assertActivationProof` e serve uma vez. */
export async function activateConnection(ctx: CompanyContext, id: string, revisao: number, prova: string | null): Promise<MetaWebConnectionDto> {
    await assertCanManageSends(ctx)
    const before = await findUsable(ctx.companyId, id)
    assertRevision(before, revisao)
    if (before.modo === "transmissao" && !before.atencao) {
        if (prova) {
            const used = await MarketingMetaWebConnection.updateOne({ _id: before._id, companyId: before.companyId, revisao, ...usableProof(prova, revisao) }, { $set: { confirmacaoAtivacao: null } })
            if (used.matchedCount === 0) await refuseProof(before)
        }
        return presentConnection(before)
    }
    const { pendencias } = await presentConnection(before)
    if (pendencias.length > 0) throw new DomainError(422, pendencias.join(" "), "META_CONNECTION_PENDING", { pendencias })
    // Ativação, uso da confirmação e auditoria valem juntos: sem o registro da decisão, nada passa a ser transmitido.
    const after = await inRouting(ctx.companyId, async (now, session) => {
        const { pendencias: surgidas } = await presentConnection(before, session)
        if (surgidas.length > 0) throw new DomainError(409, surgidas.join(" "), "META_CONNECTION_CONFLICT", { pendencias: surgidas })
        const saved = await saveConnection(ctx, before, { modo: "transmissao", ativadaEm: now, confirmacaoAtivacao: null }, prova, session)
        await stageActivationAudit(saved, auditOf(ctx, before, saved, "ativacao"), session)
        return saved
    })
    await flushActivationAudits(after._id)
    return announce(ctx, before, after, "ativacao")
}

export async function pauseConnection(ctx: CompanyContext, id: string, revisao: number): Promise<MetaWebConnectionDto> {
    await assertCanManageSends(ctx)
    const before = await findUsable(ctx.companyId, id)
    assertRevision(before, revisao)
    if (before.modo === "pausado") {
        await awaitDepartures(before.companyId, { conexaoId: before._id })
        return presentConnection(before)
    }
    const after = await saveConnection(ctx, before, { modo: "pausado", ativadaEm: null })
    return settleConnection(ctx, before, after, "pausa")
}

/** Apaga a credencial e encerra o vínculo. O token continua válido na Meta até ser invalidado lá. */
export async function revokeConnection(ctx: CompanyContext, id: string, revisao: number): Promise<MetaWebConnectionDto> {
    await assertCanConfigureMarketing(ctx)
    const before = await findConnection(ctx.companyId, id)
    if (before.modo === "revogado") return presentConnection(before)
    assertRevision(before, revisao)
    const after = await saveConnection(ctx, before, { modo: "revogado", credencial: null, ativadaEm: null, atencao: null, verificacao: null, confirmacaoAtivacao: null })
    return settleConnection(ctx, before, after, "revogacao")
}
