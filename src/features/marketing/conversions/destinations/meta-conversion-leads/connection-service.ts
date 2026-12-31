import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { MarketingMetaConversionLeadsConnection as Connections, type LeadConnection } from "@/lib/db/models/MarketingMetaConversionLeadsConnection"
import { MarketingMetaPage } from "@/lib/db/models/MarketingMetaPage"
import { MarketingMetaForm } from "@/lib/db/models/MarketingMetaForm"
import { MarketingEventDefinition } from "@/lib/db/models/MarketingEventDefinition"
import { recordAudit } from "@/lib/audit/record"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { encryptSecret } from "@/lib/crypto/secretBox"
import { assertFullSendScope, hasFullSendScope } from "../../../google-ads/services/authority"
import { assertCanManageLeadAds, canManageLeadAds } from "../../../meta-lead-ads/services/access"
import { assertCanReadSettings, assertMarketing } from "../../../services/access"
import { publishMarketingUpdated } from "../../../services/events"
import { listEvents } from "../../services/event-definition-service"
import { marketingAvailability } from "../../services/availability"
import { awaitDepartures } from "../../services/meta-departure"
import { stagesOf, sameMapping } from "./mapping"
import type { Configuration, ConnectionDto, Options, Overview } from "./types"

const conflict = () => new DomainError(409, "A conexão mudou. Confira a versão atual antes de continuar.")
export const activationNotConfirmed = () => new DomainError(403, "Confirme novamente a ativação.", "ACTIVATION_NOT_CONFIRMED")
export function assertRevision(doc: LeadConnection, revision: number) {
    if (doc.revisao !== revision) throw conflict()
}
export async function findConnection(companyId: string, id: string) {
    await dbConnect()
    const doc = Types.ObjectId.isValid(id) ? await Connections.findOne({ companyId, _id: id }).select("+credencial +confirmacaoAtivacao").lean<LeadConnection>() : null
    if (!doc) throw new DomainError(404, "Conexão não encontrada")
    return doc
}
async function options(companyId: string): Promise<Options> {
    const pages = await MarketingMetaPage.find({ companyId, estado: "operacional" }, "pageId nome").lean()
    const forms = await MarketingMetaForm.find({ companyId, ativo: true, pageId: { $in: pages.map((p) => p.pageId) } }, "nome pageId").lean()
    const events = await MarketingEventDefinition.find({ companyId, ativo: true }, "nome acontecimento referencia").lean()
    return {
        formularios: forms.map((f) => ({ id: String(f._id), nome: `${pages.find((p) => p.pageId === f.pageId)?.nome} · ${f.nome}` })),
        eventos: events.flatMap((e) => e.acontecimento === "submissao_site" ? [] : [{ id: String(e._id), nome: e.nome, acontecimento: e.acontecimento, referencia: e.referencia ?? null }]),
    }
}
export async function getConnectionOptions(ctx: CompanyContext): Promise<Options> {
    assertCanReadSettings(ctx)
    const { eventos } = await listEvents(ctx)
    const available = await options(ctx.companyId)
    return { ...available, eventos: available.eventos.filter((e) => eventos.some((item) => item.id === e.id && item.situacao === "ativo")) }
}
function validate(input: Configuration, available: Options) {
    const etapas = stagesOf(input, available)
    if (!etapas) throw new DomainError(409, "Escolha formulários ativos e eventos distintos, começando pela criação do lead.")
    return { nome: input.nome, datasetId: input.datasetId, formularios: input.formularios, etapas }
}
export function present(doc: LeadConnection, available: Options, full: boolean): ConnectionDto {
    const pendencias: string[] = []
    const valid = sameMapping(doc, available)
    if (!valid) pendencias.push("Revise os formulários e eventos ativos.")
    if (doc.atencao) pendencias.push(doc.atencao)
    if (!doc.verificacao?.ok) pendencias.push("Verifique o acesso ao conjunto de dados.")
    if (doc.teste?.resultado !== "recebido") pendencias.push("Envie um teste e confirme o recebimento pela Meta.")
    return {
        id: String(doc._id),
        nome: doc.nome,
        datasetId: doc.datasetId,
        modo: doc.modo,
        revisao: doc.revisao,
        formularios: full ? doc.formularios : [],
        etapas: (full ? doc.etapas : doc.etapas.slice(0, 1)).map(({ eventoId, nome }) => ({ eventoId: full ? eventoId : "", nome })),
        requerAtencao: !!doc.atencao || !valid,
        pendencias,
        verificada: !!doc.verificacao?.ok,
        testada: doc.teste?.resultado === "recebido",
        ultimaVerificacao: doc.verificacao?.em.toISOString() ?? null,
        ultimoTeste: doc.teste?.em.toISOString() ?? null,
        resultado: doc.teste?.resultado ?? null,
        historico: full ? doc.historico.map(({ em, acao, revisao }) => ({ em: em.toISOString(), acao, revisao })) : [],
    }
}
const canRead = (ctx: CompanyContext) => ctx.can("marketing.view") || ctx.can("marketing.configure")
export async function listConnections(ctx: CompanyContext): Promise<Overview> {
    assertMarketing(ctx, "marketing.view", "marketing.configure", "marketing.manage_sends")
    await dbConnect()
    const docs = await Connections.find({ companyId: ctx.companyId }).lean<LeadConnection[]>()
    const available = canRead(ctx) ? await getConnectionOptions(ctx) : await options(ctx.companyId)
    return { conexoes: docs.map((doc) => present(doc, available, canRead(ctx))), podeConfigurar: await canManageLeadAds(ctx), podeGerir: await hasFullSendScope(ctx) }
}
export async function getConnection(ctx: CompanyContext, id: string) {
    assertMarketing(ctx, "marketing.view", "marketing.configure", "marketing.manage_sends")
    return present(await findConnection(ctx.companyId, id), await options(ctx.companyId), canRead(ctx))
}
async function settle(ctx: CompanyContext, doc: LeadConnection, before: LeadConnection | null) {
    const summary = (c: LeadConnection) => ({ nome: c.nome, modo: c.modo, revisao: c.revisao, configuracao: c.configuracao, operacao: c.historico.at(-1)?.acao })
    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: "MarketingConversionLeads",
        entidadeId: String(doc._id),
        acao: before ? "ATUALIZAR" : "CRIAR",
        antes: before ? summary(before) : undefined,
        depois: summary(doc),
    })
    await publishMarketingUpdated(ctx.companyId)
    return present(doc, await options(ctx.companyId), canRead(ctx))
}
export async function save(ctx: CompanyContext, doc: LeadConnection, acao: string, changes: Partial<LeadConnection>, proof?: string | null) {
    const { companyId, _id, revisao } = doc
    const saved = await Connections.findOneAndUpdate(
        {
            companyId,
            _id,
            revisao,
            ...(proof ? { "confirmacaoAtivacao.hash": proof, "confirmacaoAtivacao.revisao": revisao, $expr: { $gt: ["$confirmacaoAtivacao.expiraEm", "$$NOW"] } } : {}),
        },
        { $inc: { revisao: 1 }, $set: { ...changes, confirmacaoAtivacao: null }, $push: { historico: { em: new Date(), por: ctx.auth.userId, acao, revisao: revisao + 1 } } },
        { returnDocument: "after" },
    )
        .lean<LeadConnection>()
        .catch((e: unknown) => {
            if ((e as { code?: number }).code === 11000) throw new DomainError(409, "Outro destino já transmite este formulário. Pause-o antes de ativar.")
            throw e
        })
    if (!saved) throw proof ? activationNotConfirmed() : conflict()
    await awaitDepartures(companyId, { conexaoId: _id })
    return settle(ctx, saved, doc)
}
export async function createConnection(ctx: CompanyContext, input: Configuration & { credencial: string }) {
    await assertCanManageLeadAds(ctx)
    const config = validate(input, await getConnectionOptions(ctx))
    const inicio = new Date()
    const doc = await Connections.create({
        ...config,
        companyId: ctx.companyId,
        inicio,
        credencial: encryptSecret(input.credencial),
        historico: [{ em: inicio, acao: "Cadastro", por: ctx.auth.userId, revisao: 1 }],
    })
    return settle(ctx, doc.toObject(), null)
}
export async function updateConnection(ctx: CompanyContext, id: string, input: Configuration & { revisao: number }) {
    await assertCanManageLeadAds(ctx)
    const doc = await findConnection(ctx.companyId, id)
    assertRevision(doc, input.revisao)
    const config = validate(input, await getConnectionOptions(ctx))
    const { nome, datasetId, formularios, etapas, configuracao, inicio } = doc
    const now = new Date()
    return save(ctx, doc, "Edição", {
        ...config,
        inicio: now,
        configuracao: configuracao + 1,
        versoes: [...doc.versoes, { nome, datasetId, formularios, etapas, configuracao, inicio, fim: now }],
        modo: "simulacao",
        ativadaEm: null,
        verificacao: null,
        teste: null,
        atencao: null,
    })
}
export async function reconnectConnection(ctx: CompanyContext, id: string, input: { revisao: number; credencial: string }) {
    await assertCanManageLeadAds(ctx)
    const doc = await findConnection(ctx.companyId, id)
    assertRevision(doc, input.revisao)
    return save(ctx, doc, "Reconexão", { credencial: encryptSecret(input.credencial), modo: "simulacao", verificacao: null, teste: null, atencao: null })
}
export async function activateConnection(ctx: CompanyContext, id: string, revisao: number, proof: string | null) {
    await assertFullSendScope(ctx)
    const doc = await findConnection(ctx.companyId, id)
    assertRevision(doc, revisao)
    const availability = await marketingAvailability(ctx.companyId, new Date())
    const dto = present(doc, canRead(ctx) ? await getConnectionOptions(ctx) : await options(ctx.companyId), false)
    if (doc.modo === "transmissao" || dto.pendencias.length || availability.impedimento || !["atribuicao", "compartilhamento"].every((p) => availability.finalidades.includes(p)))
        throw new DomainError(409, "Revise as pendências e habilite atribuição e compartilhamento no Marketing.")
    return save(ctx, doc, "Ativação", { modo: "transmissao", ativadaEm: new Date() }, proof)
}
export async function pauseConnection(ctx: CompanyContext, id: string, revisao: number) {
    await assertFullSendScope(ctx)
    const doc = await findConnection(ctx.companyId, id)
    assertRevision(doc, revisao)
    return save(ctx, doc, "Pausa", { modo: "pausado" })
}
