import { Types, type ClientSession } from "mongoose"
import { dbConnect } from "@/lib/db"
import { MarketingEventDefinition } from "@/lib/db/models/MarketingEventDefinition"
import { MarketingForm } from "@/lib/db/models/MarketingForm"
import { MarketingGoogleConnection, type IMarketingGoogleConnection } from "@/lib/db/models/MarketingGoogleConnection"
import { MarketingGoogleMapping, type IGoogleMappingPeriod, type IGoogleOrigin, type IGoogleTarget, type IMarketingGoogleMapping } from "@/lib/db/models/MarketingGoogleMapping"
import { MarketingSite } from "@/lib/db/models/MarketingSite"
import { inTransaction } from "@/lib/db/transaction"
import { DomainError, fieldDomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { recordAudit } from "@/lib/audit/record"
import { loggerFor } from "@/lib/logger"
import { marketingAvailability } from "../../conversions/services/availability"
import { assertCanConfigureMarketing, assertMarketing } from "../../services/access"
import { publishMarketingUpdated } from "../../services/events"
import { acceptsContact } from "../resolve"
import type { MappingActivateData, MappingCreateData, MappingPauseData, MappingUpdateData } from "../schemas"
import { assertFullSendScope } from "./authority"
import { accountName, assertMarketingPlan } from "./connection-service"

/** Vínculos entre eventos comerciais e ações do Google Ads (ZC-98), com vigência. Mudar o destino volta à simulação. */

const AUDIT_ENTITY = "MarketingGoogleVinculo"
const notFound = () => new DomainError(404, "Vínculo não encontrado")
const conflict = () => new DomainError(409, "O vínculo foi alterado por outra pessoa. Recarregue e tente de novo.", "MARKETING_GOOGLE_CONFLICT")
const duplicated = () => new DomainError(409, "Já existe um vínculo deste evento com a mesma origem e a mesma ação", "MARKETING_GOOGLE_MAPPING_DUPLICATED")

async function findMapping(companyId: string, id: string): Promise<IMarketingGoogleMapping> {
    if (!Types.ObjectId.isValid(id)) throw notFound()
    await dbConnect()
    const doc = (await MarketingGoogleMapping.findOne({ _id: id, companyId: new Types.ObjectId(companyId) }).lean()) as IMarketingGoogleMapping | null
    if (!doc) throw notFound()
    return doc
}

async function resolveOriginInput(companyId: Types.ObjectId, { tipo, siteId, formId }: MappingCreateData["origem"]): Promise<IGoogleOrigin> {
    if (tipo === "sites") return { tipo, siteId: null, formId: null }
    if (tipo === "site") {
        if (!(await MarketingSite.exists({ _id: siteId, companyId }))) throw fieldDomainError(422, "Escolha um site da empresa", "MARKETING_GOOGLE_ORIGIN", "origem.siteId")
        return { tipo, siteId: new Types.ObjectId(siteId!), formId: null }
    }
    const form = (await MarketingForm.findOne({ _id: formId, companyId }, "siteId").lean()) as { _id: Types.ObjectId; siteId: Types.ObjectId } | null
    if (!form) throw fieldDomainError(422, "Escolha um formulário da empresa", "MARKETING_GOOGLE_ORIGIN", "origem.formId")
    return { tipo, siteId: form.siteId, formId: form._id }
}

type Destination = Omit<IGoogleTarget, "eventoId" | "origem"> & Pick<IMarketingGoogleMapping, "contaNome" | "acaoNome" | "janelaDias" | "umaPorClique" | "primaria">

/** Só ações lidas do Google por uma conexão ativa da própria empresa; o id externo nunca vem da tela. */
async function resolveDestination(companyId: Types.ObjectId, input: Pick<MappingCreateData, "conexaoId" | "acaoId" | "ecl">): Promise<Destination> {
    const connection = (await MarketingGoogleConnection.findOne({ _id: input.conexaoId, companyId, situacao: "ativa" }).lean()) as IMarketingGoogleConnection | null
    if (!connection) throw fieldDomainError(422, "Escolha uma conexão ativa", "MARKETING_GOOGLE_CONNECTION", "conexaoId")
    const action = connection.acoes.find((item) => String(item._id) === input.acaoId)
    if (!action) throw fieldDomainError(422, "Escolha uma ação disponível nesta conexão", "MARKETING_GOOGLE_ACTION", "acaoId")
    if (input.ecl && !acceptsContact(connection, action.contaId)) throw fieldDomainError(422, "Aceite os termos de dados do cliente e ative as conversões otimizadas para leads no Google Ads; depois atualize as contas", "MARKETING_GOOGLE_TERMS", "ecl")
    return {
        conexaoId: connection._id,
        contaId: action.contaId,
        loginId: action.loginId,
        acaoId: action.acaoId,
        ecl: input.ecl,
        contaNome: accountName(connection.contas, action.contaId),
        acaoNome: action.nome,
        janelaDias: action.janelaDias,
        umaPorClique: action.umaPorClique,
        primaria: action.primaria,
    }
}

const describe = (doc: IMarketingGoogleMapping) => ({ conta: doc.contaNome, acao: doc.acaoNome, origem: doc.origem.tipo, conversoesOtimizadas: doc.ecl, modo: doc.modo, pausado: doc.pausado, configuracao: doc.configuracao, versao: doc.versao })

async function settle(ctx: CompanyContext, doc: IMarketingGoogleMapping, operacao: string, antes: IMarketingGoogleMapping | null): Promise<void> {
    const entidadeId = String(doc._id)
    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: AUDIT_ENTITY,
        entidadeId,
        acao: antes ? "ATUALIZAR" : "CRIAR",
        ...(antes ? { antes: describe(antes) } : {}),
        depois: { operacao, ...describe(doc) },
    })
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId, module: "marketing" }).info({ vinculoId: entidadeId, operacao, versao: doc.versao }, "[marketing] Vínculo do Google Ads alterado")
    await publishMarketingUpdated(ctx.companyId)
}

const periodOf = (doc: Omit<IMarketingGoogleMapping, "vigencias">, inicio: Date): IGoogleMappingPeriod => ({
    eventoId: doc.eventoId,
    origem: doc.origem,
    conexaoId: doc.conexaoId,
    contaId: doc.contaId,
    loginId: doc.loginId,
    acaoId: doc.acaoId,
    ecl: doc.ecl,
    configuracao: doc.configuracao,
    modo: doc.modo,
    ativo: !doc.pausado,
    inicio,
    fim: null,
})

export async function createMapping(ctx: CompanyContext, input: MappingCreateData, now = new Date()): Promise<string> {
    await assertCanConfigureMarketing(ctx)
    await assertMarketingPlan(ctx.companyId)
    await dbConnect()
    const companyId = new Types.ObjectId(ctx.companyId)
    if (!(await MarketingEventDefinition.exists({ _id: input.eventoId, companyId }))) throw fieldDomainError(422, "Escolha um evento da empresa", "MARKETING_GOOGLE_EVENT", "eventoId")
    const autor = ctx.auth.userId
    const base = {
        _id: new Types.ObjectId(),
        companyId,
        eventoId: new Types.ObjectId(input.eventoId),
        origem: await resolveOriginInput(companyId, input.origem),
        ...(await resolveDestination(companyId, input)),
        modo: "simulacao" as const,
        pausado: false,
        configuracao: 1,
        validada: null,
        ativadoPor: null,
        ativadoEm: null,
        problema: null,
        versao: 1,
        createdBy: autor,
        createdAt: now,
        updatedBy: autor,
        updatedAt: now,
    }
    const doc: IMarketingGoogleMapping = { ...base, vigencias: [periodOf(base, now)] }
    try {
        await MarketingGoogleMapping.create(doc)
    } catch (error) {
        if ((error as { code?: number }).code === 11000) throw duplicated()
        throw error
    }
    await settle(ctx, doc, "criar", null)
    return String(doc._id)
}

type ConfirmedConnection = Pick<IMarketingGoogleConnection, "_id" | "versao" | "acoes">

/**
 * Fecha a vigência atual e abre outra: o que aconteceu antes continua com a configuração da época. Com `confirmed`, só grava
 * se a conexão ainda for a que foi lida; escrever nela na mesma transação disputa com a leitura das contas.
 */
async function change(ctx: CompanyContext, current: IMarketingGoogleMapping, patch: Partial<IMarketingGoogleMapping>, operacao: string, now: Date, confirmed?: ConfirmedConnection): Promise<void> {
    const next = { ...current, ...patch, versao: current.versao + 1, updatedBy: ctx.auth.userId, updatedAt: now }
    next.vigencias = [...current.vigencias.map((item) => (item.fim ? item : { ...item, fim: now })), periodOf(next, now)]
    const { _id, companyId, ...$set } = next
    const write = async (session?: ClientSession) => {
        if (confirmed) {
            const held = await MarketingGoogleConnection.updateOne({ _id: confirmed._id, companyId, situacao: "ativa", versao: confirmed.versao }, { $inc: { usos: 1 } }, { session })
            if (held.matchedCount === 0) throw conflict()
        }
        const saved = await MarketingGoogleMapping.updateOne({ _id, companyId, versao: current.versao }, { $set }, { session })
        if (saved.matchedCount === 0) throw conflict()
    }
    try {
        await (confirmed ? inTransaction(write) : write())
    } catch (error) {
        if ((error as { code?: number }).code === 11000) throw duplicated()
        throw error
    }
    await settle(ctx, next, operacao, current)
}

async function openForChange(ctx: CompanyContext, id: string, versao: number): Promise<IMarketingGoogleMapping> {
    const current = await findMapping(ctx.companyId, id)
    if (current.versao !== versao) throw conflict()
    return current
}

const sameId = (a: Types.ObjectId | null, b: Types.ObjectId | null) => String(a ?? "") === String(b ?? "")

export async function updateMapping(ctx: CompanyContext, id: string, input: MappingUpdateData, now = new Date()): Promise<void> {
    await assertCanConfigureMarketing(ctx)
    await assertMarketingPlan(ctx.companyId)
    const current = await openForChange(ctx, id, input.versao)
    const origem = await resolveOriginInput(current.companyId, input.origem)
    const destination = await resolveDestination(current.companyId, input)
    const same =
        origem.tipo === current.origem.tipo && sameId(origem.siteId, current.origem.siteId) && sameId(origem.formId, current.origem.formId) && sameId(destination.conexaoId, current.conexaoId) && destination.contaId === current.contaId && destination.acaoId === current.acaoId && destination.ecl === current.ecl
    if (same) return
    // Outro destino: a validação e a ativação confirmaram o anterior.
    await change(ctx, current, { origem, ...destination, configuracao: current.configuracao + 1, modo: "simulacao", validada: null, ativadoPor: null, ativadoEm: null, problema: null }, "alterar", now)
}

export async function activateMapping(ctx: CompanyContext, id: string, input: MappingActivateData, now = new Date()): Promise<void> {
    await assertFullSendScope(ctx)
    const current = await openForChange(ctx, id, input.versao)
    if (current.configuracao !== input.configuracao) throw conflict()
    const { impedimento } = await marketingAvailability(ctx.companyId, now)
    if (impedimento) throw new DomainError(409, impedimento === "plano_indisponivel" ? "O plano da empresa não inclui Marketing" : "Ligue o Marketing em Geral antes de ativar o envio", "MARKETING_UNAVAILABLE")
    if (current.validada?.configuracao !== current.configuracao) throw new DomainError(409, "Valide esta configuração com o Google antes de ativar o envio", "MARKETING_GOOGLE_NOT_VALIDATED")
    const connection = (await MarketingGoogleConnection.findOne({ _id: current.conexaoId, companyId: current.companyId, situacao: "ativa" }, "acoes versao").lean()) as ConfirmedConnection | null
    const action = connection?.acoes.find((item) => item.contaId === current.contaId && item.acaoId === current.acaoId)
    if (!connection || !action) throw new DomainError(409, "A conexão ou a ação deste vínculo não está disponível. Reconecte ou atualize as contas.", "MARKETING_GOOGLE_CONNECTION")
    // A leitura das contas ainda não chegou ao vínculo: a pessoa confirmou o retrato anterior da ação.
    if (action.primaria !== current.primaria || action.nome !== current.acaoNome) throw conflict()
    if (current.modo === "transmissao" && !current.pausado && !current.problema) return
    await change(ctx, current, { modo: "transmissao", pausado: false, ativadoPor: ctx.auth.userId, ativadoEm: now, problema: null }, "ativar", now, connection)
}

/** Pausar vale na hora e sempre é possível, inclusive sem o plano. Retomar o envio real é ativar de novo. */
export async function pauseMapping(ctx: CompanyContext, id: string, input: MappingPauseData, now = new Date()): Promise<void> {
    if (input.pausado && ctx.can("marketing.configure") && !ctx.can("marketing.manage_sends")) await assertCanConfigureMarketing(ctx)
    else assertMarketing(ctx, "marketing.manage_sends")
    const current = await openForChange(ctx, id, input.versao)
    if (current.pausado === input.pausado) return
    if (!input.pausado && current.modo === "transmissao") return activateMapping(ctx, id, { versao: current.versao, configuracao: current.configuracao }, now)
    if (!input.pausado) await assertFullSendScope(ctx)
    await change(ctx, current, { pausado: input.pausado }, input.pausado ? "pausar" : "retomar", now)
}
