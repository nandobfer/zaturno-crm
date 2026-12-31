import { randomUUID } from "crypto"
import { dbConnect } from "@/lib/db"
import { MarketingMetaForm, type IMarketingMetaForm, type IMetaFormConfig } from "@/lib/db/models/MarketingMetaForm"
import { MarketingMetaPage, type IMarketingMetaPage } from "@/lib/db/models/MarketingMetaPage"
import { MarketingMetaReceipt, type IMarketingMetaReceipt } from "@/lib/db/models/MarketingMetaReceipt"
import { Client, type IClient } from "@/lib/db/models/Client"
import { Lead, type ILead } from "@/lib/db/models/Lead"
import { systemCompanyContext } from "@/lib/auth/system-context"
import { decryptSecret } from "@/lib/crypto/secretBox"
import { runAfterResponse } from "@/lib/after-response"
import { loggerFor } from "@/lib/logger"
import { getActiveCustomFields } from "@/features/custom-fields/services/custom-field-service"
import { leadOrSurvivor } from "@/features/funnel/utils/absorbed-lead"
import { getRetentionPolicy } from "../../services/policy-service"
import { LEAD_ADS, LEAD_ADS_ACTOR, type ReceiptReason, type ReceiptState } from "../constants"
import { readForm, readSubmission, type MetaSubmission } from "../graph/api"
import type { LeadGraphFailure } from "../graph/client"
import { mapAnswers, structureChanges } from "../utils/mapping"
import { openOpportunity, LostReceiptError } from "./commercial"
import { leadAdsUnavailable, markPageForReconnection } from "./connection-service"
import { destinationIssue } from "./destination"
import { publishLeadAdsUpdated } from "./events"
import { associateSubmission } from "./origin"
import { completeClient, resolvePerson } from "./person"
import { countOpportunity, countPending, countRead } from "./telemetry"

/**
 * Fila dos formulários da Meta (ZC-96, 3.6), no próprio processo e com o estado no banco. A reserva (`token` e
 * `proximaEm`) vence sozinha: um reinício no meio só atrasa o recebimento. Com `leadId` gravado, a retomada completa a
 * ficha e a origem, sem passar outra vez pela criação.
 */
type Outcome = { estado: ReceiptState; motivo: ReceiptReason; campos?: string[] } | { retry: ReceiptReason }

const DUE = { returnDocument: "after", sort: { proximaEm: 1 } } as const

async function claim(now: Date, id?: IMarketingMetaReceipt["_id"]): Promise<IMarketingMetaReceipt | null> {
    const due = { ...(id ? { _id: id } : {}), proximaEm: { $lte: now }, expiraEm: { $gt: now }, leadgenId: { $ne: null } }
    const reserve = { token: randomUUID(), proximaEm: new Date(now.getTime() + LEAD_ADS.reservaMs) }
    const fresh = await MarketingMetaReceipt.findOneAndUpdate({ ...due, leadId: null }, { $set: { ...reserve, estado: "processando" }, $inc: { tentativas: 1 } }, DUE).lean()
    return (fresh ?? (await MarketingMetaReceipt.findOneAndUpdate({ ...due, leadId: { $ne: null } }, { $set: reserve, $inc: { tentativas: 1 } }, DUE).lean())) as IMarketingMetaReceipt | null
}

/** Solta a reserva; `false` = outro executor (ou um cancelamento) já mudou o recebimento. */
async function release(receipt: IMarketingMetaReceipt, set: Record<string, unknown>): Promise<boolean> {
    const result = await MarketingMetaReceipt.updateOne({ _id: receipt._id, companyId: receipt.companyId, token: receipt.token }, { $set: { token: null, proximaEm: null, ...set } })
    return result.modifiedCount > 0
}

const nextAttempt = (tentativas: number, now: Date) => new Date(now.getTime() + Math.min(LEAD_ADS.esperaInicialMs * 2 ** Math.max(0, tentativas - 1), LEAD_ADS.esperaMaximaMs))

function fromGraph(falha: LeadGraphFailure): Outcome {
    if (falha === "acesso") return { estado: "reconexao", motivo: "acesso_recusado" }
    if (falha === "ausente") return { estado: "reconexao", motivo: "lead_indisponivel" }
    return { retry: "falha_temporaria" }
}

/** Copia a estrutura atual do formulário quando a guardada envelheceu; sem resposta, vale a guardada. */
async function freshStructure(form: IMarketingMetaForm, token: string, now: Date): Promise<IMarketingMetaForm> {
    if (now.getTime() - form.sincronizadoEm.getTime() < LEAD_ADS.estruturaMs) return form
    const read = await readForm(form.formId, token)
    if (!read.ok) return form
    const { perguntas, avisos, situacaoMeta, nome } = read.data
    await MarketingMetaForm.updateOne({ _id: form._id, companyId: form.companyId }, { $set: { perguntas, avisos, situacaoMeta, nome, sincronizadoEm: now } })
    return { ...form, perguntas, avisos, situacaoMeta, nome }
}

interface Loaded {
    page: IMarketingMetaPage
    form: IMarketingMetaForm & { configuracao: IMetaFormConfig }
    leadgenId: string
    submission: MetaSubmission
}

async function load(receipt: IMarketingMetaReceipt, now: Date): Promise<Loaded | Outcome> {
    const where = { companyId: receipt.companyId, pageId: receipt.pageId }
    const page = (await MarketingMetaPage.findOne(where).lean()) as IMarketingMetaPage | null
    if (page?.estado !== "operacional" || !page.accessToken) return { estado: "reconexao", motivo: "pagina_desconectada" }
    const stored = (await MarketingMetaForm.findOne({ ...where, formId: receipt.formId }).lean()) as IMarketingMetaForm | null
    if (!stored?.configuracao) return { estado: "mapeamento", motivo: "formulario_sem_configuracao" }
    const token = decryptSecret(page.accessToken)
    const leadgenId = decryptSecret(receipt.leadgenId!)
    const read = await readSubmission(leadgenId, token)
    if (!read.ok) {
        if (read.falha === "acesso") await markPageForReconnection(page, "acesso")
        return fromGraph(read.falha)
    }
    if (read.data.formId && read.data.formId !== receipt.formId) return { estado: "cancelado", motivo: "formulario_divergente" }
    if (!receipt.consultadaEm) {
        const first = await MarketingMetaReceipt.updateOne({ _id: receipt._id, companyId: receipt.companyId, token: receipt.token, consultadaEm: null }, { $set: { consultadaEm: now } })
        if (first.modifiedCount > 0) countRead()
    }
    const form = await freshStructure(stored, token, now)
    return { page, form: form as Loaded["form"], leadgenId, submission: read.data }
}

/** Resolve a oportunidade; a reserva continua, para a origem. */
async function resolve(receipt: IMarketingMetaReceipt, { form, submission }: Loaded, now: Date): Promise<{ criado: boolean; pendentes: string[] } | Outcome> {
    const companyId = String(receipt.companyId)
    const config = form.configuracao
    const changed = structureChanges(form, config)
    if (changed.length > 0) return { estado: "mapeamento", motivo: "estrutura_alterada", campos: changed }
    const issue = await destinationIssue(companyId, config)
    if (issue) return { estado: "destino", motivo: issue }
    const ctx = await systemCompanyContext(companyId, LEAD_ADS_ACTOR)
    if (!ctx) return { retry: "marketing_indisponivel" }
    const mapped = mapAnswers(form, config, submission.respostas, await getActiveCustomFields(companyId, "clientes"))
    const invalid = mapped.itens.filter((item) => item.situacao === "invalido").map((item) => item.destino)
    const pessoa = await resolvePerson(ctx, mapped.pessoa, config.filialId ? String(config.filialId) : null)
    if (!pessoa.ok) return pessoa.motivo === "opt_out" ? { estado: "opt_out", motivo: "opt_out" } : { estado: "identificacao", motivo: pessoa.motivo, campos: invalid }
    const pendentes = [...new Set([...invalid, ...pessoa.pendentes])]
    const opened = await openOpportunity({ receipt, form, pessoa, camposPendentes: pendentes, now })
    return opened ? { criado: opened.criado, pendentes } : { estado: "destino", motivo: "vendedor_indisponivel" }
}

/** Ficha pendente de uma oportunidade já criada: aplica quando o contato já tem cliente. */
async function completePending(receipt: IMarketingMetaReceipt, { form, submission }: Loaded): Promise<string[]> {
    if (receipt.camposPendentes.length === 0) return []
    const companyId = String(receipt.companyId)
    const lead = (await Lead.findOne({ ...leadOrSurvivor(receipt.leadId!), companyId: receipt.companyId }).select("clientId").lean()) as Pick<ILead, "clientId"> | null
    const client = lead?.clientId ? ((await Client.findOne({ _id: lead.clientId, companyId: receipt.companyId }).lean()) as IClient | null) : null
    const ctx = client && structureChanges(form, form.configuracao).length === 0 ? await systemCompanyContext(companyId, LEAD_ADS_ACTOR) : null
    if (!client || !ctx) return receipt.camposPendentes
    const mapped = mapAnswers(form, form.configuracao, submission.respostas, await getActiveCustomFields(companyId, "clientes"))
    return [...new Set([...mapped.itens.filter((item) => item.situacao === "invalido").map((item) => item.destino), ...(await completeClient(ctx, client, mapped.pessoa))])]
}

const isOutcome = (value: object): value is Outcome => "retry" in value || "motivo" in value

async function finish(receipt: IMarketingMetaReceipt, outcome: Outcome, now: Date): Promise<void> {
    // Oportunidade já resolvida nunca volta a uma pendência: só a parte que faltou espera.
    if (receipt.leadId || "retry" in outcome) {
        const motivo = "retry" in outcome ? outcome.retry : outcome.motivo
        const saved = await release(receipt, { proximaEm: nextAttempt(receipt.tentativas, now), ...(receipt.leadId ? {} : { estado: "retentativa", motivo }) })
        if (saved && !receipt.leadId) countPending(receipt.motivo, motivo)
        return
    }
    const { estado, motivo, campos } = outcome
    const saved = await release(receipt, { estado, motivo, camposPendentes: campos ?? [], ...(estado === "opt_out" || estado === "cancelado" ? { leadgenId: null, resolvidaEm: now } : {}) })
    if (saved) countPending(receipt.motivo, motivo)
}

async function processReceipt(claimed: IMarketingMetaReceipt, now: Date): Promise<void> {
    let receipt = claimed
    const log = loggerFor({ companyId: String(receipt.companyId), module: "marketing" })
    try {
        if (await leadAdsUnavailable(String(receipt.companyId))) return await finish(receipt, { retry: "marketing_indisponivel" }, now)
        const loaded = await load(receipt, now)
        if (isOutcome(loaded)) return await finish(receipt, loaded, now)
        let pendentes: string[]
        if (receipt.leadId) pendentes = await completePending(receipt, loaded)
        else {
            const resolved = await resolve(receipt, loaded, now)
            if (isOutcome(resolved)) return await finish(receipt, resolved, now)
            countOpportunity(receipt, resolved.criado, new Date())
            pendentes = resolved.pendentes
            receipt = (await MarketingMetaReceipt.findOne({ _id: receipt._id, companyId: receipt.companyId }).lean()) as IMarketingMetaReceipt
        }
        const manterId = pendentes.length > 0
        if (receipt.origemPendente) await associateSubmission({ receipt, form: loaded.form, paginaNome: loaded.page.nome, leadgenId: loaded.leadgenId, submission: loaded.submission, manterId }, now)
        await release(receipt, { camposPendentes: pendentes, tentativas: 0, ...(manterId ? {} : { leadgenId: null }) })
        log.info({ recebimentoId: String(receipt._id), leadId: String(receipt.leadId), criado: receipt.criado }, "[lead-ads] Recebimento concluído")
    } catch (error) {
        if (error instanceof LostReceiptError) return
        // Só o tipo do erro: a mensagem pode trazer a resposta da pessoa.
        log.error({ recebimentoId: String(receipt._id), erro: error instanceof Error ? error.name : "desconhecido", code: (error as { code?: unknown })?.code }, "[lead-ads] Falha ao processar o recebimento: a rotina tenta de novo")
        await finish(receipt, { retry: "falha_temporaria" }, now)
    } finally {
        await publishLeadAdsUpdated(String(receipt.companyId)).catch(() => undefined)
    }
}

/** Acabou o prazo de recuperação ou o do controle de repetição. */
export async function expireReceipts(now = new Date()): Promise<number> {
    const policy = await getRetentionPolicy()
    // Prazo global menor também vale para o que já está guardado.
    const limit = new Date(now.getTime() - Math.min(LEAD_ADS.recuperacaoDias, policy.prazos.retencaoEvidencias) * 86_400_000)
    const due = { leadgenId: { $ne: null }, $or: [{ expiraEm: { $lte: now } }, { recebidaEm: { $lte: limit } }] }
    const cleared = { leadgenId: null, proximaEm: null, token: null, origemPendente: false }
    const expired = await MarketingMetaReceipt.updateMany({ ...due, leadId: null }, { $set: { ...cleared, estado: "expirado", motivo: "prazo_encerrado", camposPendentes: [], resolvidaEm: now } })
    for (let i = 0; i < expired.modifiedCount; i++) countPending(null, "prazo_encerrado")
    await MarketingMetaReceipt.updateMany({ ...due, leadId: { $ne: null } }, { $set: cleared })
    await MarketingMetaReceipt.deleteMany({ apagarEm: { $lte: now } })
    return expired.modifiedCount
}

let running: Promise<number> | null = null

async function drain(): Promise<number> {
    await dbConnect()
    const deadline = Date.now() + LEAD_ADS.orcamentoMs
    let done = 0
    while (done < LEAD_ADS.lote && Date.now() < deadline) {
        const receipt = await claim(new Date())
        if (!receipt) break
        await processReceipt(receipt, new Date())
        done += 1
    }
    return done
}

/** Uma execução por vez no processo; entre processos, a reserva no banco decide. */
export function runLeadAdsQueue(): Promise<number> {
    running ??= drain().finally(() => {
        running = null
    })
    return running
}

export async function processReceiptById(id: IMarketingMetaReceipt["_id"], now = new Date()): Promise<void> {
    const receipt = await claim(now, id)
    if (receipt) await processReceipt(receipt, now)
}

export const kickLeadAdsQueue = () => runAfterResponse("lead-ads", runLeadAdsQueue)
