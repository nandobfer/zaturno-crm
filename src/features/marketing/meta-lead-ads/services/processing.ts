import { randomUUID } from "crypto"
import { dbConnect } from "@/lib/db"
import { MarketingMetaForm, type IMarketingMetaForm, type IMetaFormConfig } from "@/lib/db/models/MarketingMetaForm"
import { MarketingMetaPage, type IMarketingMetaPage } from "@/lib/db/models/MarketingMetaPage"
import { MarketingMetaReceipt, type IMarketingMetaReceipt } from "@/lib/db/models/MarketingMetaReceipt"
import { Lead, type ILead } from "@/lib/db/models/Lead"
import { systemCompanyContext } from "@/lib/auth/system-context"
import { decryptSecret } from "@/lib/crypto/secretBox"
import { runAfterResponse } from "@/lib/after-response"
import { loggerFor } from "@/lib/logger"
import { getActiveCustomFields } from "@/features/custom-fields/services/custom-field-service"
import { leadOrSurvivor } from "@/features/funnel/utils/absorbed-lead"
import { getRetentionPolicy } from "../../services/policy-service"
import { FIXED_TARGET_LABELS, LEAD_ADS, LEAD_ADS_ACTOR, type ReceiptReason, type ReceiptState } from "../constants"
import { readForm, readSubmission, type MetaSubmission } from "../graph/api"
import type { LeadGraphFailure } from "../graph/client"
import { mapAnswers, structureChanges } from "../utils/mapping"
import { overdueReceipts, recoverableReceipts } from "../utils/retention"
import { hasDestination, openOpportunity, LostReceiptError } from "./commercial"
import { leadAdsUnavailable, markPageForReconnection } from "./connection-service"
import { destinationIssue } from "./destination"
import { publishReceiptsUpdated } from "./events"
import { associateSubmission, claimsProof } from "./origin"
import { completeClient, identifyPerson, savePerson } from "./person"
import { countOpportunity, countPending, countRead } from "./telemetry"

/**
 * Fila dos formulários da Meta (ZC-96, 3.6), no próprio processo e com o estado no banco. A reserva (`token` e
 * `proximaEm`) vence sozinha: um reinício no meio só atrasa o recebimento. Com `leadId` gravado, a retomada completa a
 * ficha e a origem, sem passar outra vez pela criação.
 */
type Outcome = { estado: ReceiptState; motivo: ReceiptReason; campos?: string[] } | { retry: ReceiptReason }

const DUE = { returnDocument: "after", sort: { proximaEm: 1 } } as const

async function claim(now: Date, id?: IMarketingMetaReceipt["_id"]): Promise<IMarketingMetaReceipt | null> {
    const due = { ...(id ? { _id: id } : {}), proximaEm: { $lte: now }, ...recoverableReceipts(await getRetentionPolicy(), now), leadgenId: { $ne: null } }
    const reserve = { token: randomUUID(), gravandoAte: null, proximaEm: new Date(now.getTime() + LEAD_ADS.reservaMs) }
    const fresh = await MarketingMetaReceipt.findOneAndUpdate({ ...due, leadId: null }, { $set: { ...reserve, estado: "processando" }, $inc: { tentativas: 1 } }, DUE).lean()
    return (fresh ?? (await MarketingMetaReceipt.findOneAndUpdate({ ...due, leadId: { $ne: null } }, { $set: reserve, $inc: { tentativas: 1 } }, DUE).lean())) as IMarketingMetaReceipt | null
}

/** Solta a reserva; `false` = outro executor (ou um cancelamento) já mudou o recebimento. */
async function release(receipt: IMarketingMetaReceipt, set: Record<string, unknown>): Promise<boolean> {
    const result = await MarketingMetaReceipt.updateOne({ _id: receipt._id, companyId: receipt.companyId, token: receipt.token }, { $set: { token: null, gravandoAte: null, proximaEm: null, ...set } })
    return result.modifiedCount > 0
}

/**
 * Última conferência antes de gravar qualquer coisa da pessoa: a reserva ainda é desta execução e, daqui até ela vencer,
 * ninguém cancela o recebimento. Cancelado antes disto, nada é gravado; depois, pessoa e oportunidade terminam juntas.
 */
async function holdReceipt(receipt: IMarketingMetaReceipt): Promise<void> {
    const ate = new Date(Date.now() + LEAD_ADS.reservaMs)
    const result = await MarketingMetaReceipt.updateOne({ _id: receipt._id, companyId: receipt.companyId, token: receipt.token }, { $set: { gravandoAte: ate, proximaEm: ate } })
    if (!receipt.token || result.matchedCount === 0) throw new LostReceiptError()
}

const nextAttempt = (tentativas: number, now: Date) => new Date(now.getTime() + Math.min(LEAD_ADS.esperaInicialMs * 2 ** Math.max(0, tentativas - 1), LEAD_ADS.esperaMaximaMs))

function fromGraph(falha: LeadGraphFailure): Outcome {
    if (falha === "acesso") return { estado: "reconexao", motivo: "acesso_recusado" }
    if (falha === "ausente") return { estado: "reconexao", motivo: "lead_indisponivel" }
    return { retry: "falha_temporaria" }
}

/**
 * Copia a estrutura atual do formulário quando a guardada envelheceu. Sem resposta, a guardada só serve ao pedido
 * comercial: `confirmada` exige a leitura feita agora, porque é ela que prova o texto e a marcação da caixa.
 */
async function freshStructure(form: IMarketingMetaForm, token: string, exigir: boolean, now: Date): Promise<{ form: IMarketingMetaForm; confirmada: boolean }> {
    if (!exigir && now.getTime() - form.sincronizadoEm.getTime() < LEAD_ADS.estruturaMs) return { form, confirmada: false }
    const read = await readForm(form.formId, token)
    if (!read.ok) return { form, confirmada: false }
    const { perguntas, avisos, situacaoMeta, nome } = read.data
    await MarketingMetaForm.updateOne({ _id: form._id, companyId: form.companyId }, { $set: { perguntas, avisos, situacaoMeta, nome, sincronizadoEm: now } })
    return { form: { ...form, perguntas, avisos, situacaoMeta, nome }, confirmada: true }
}

interface Loaded {
    page: IMarketingMetaPage
    form: IMarketingMetaForm & { configuracao: IMetaFormConfig }
    leadgenId: string
    submission: MetaSubmission
    /** Há caixa marcada para registrar e a estrutura do formulário não pôde ser confirmada agora. */
    provaPendente: boolean
}

async function load(receipt: IMarketingMetaReceipt, page: IMarketingMetaPage | null, now: Date): Promise<Loaded | Outcome> {
    const where = { companyId: receipt.companyId, pageId: receipt.pageId }
    if (page?.estado === "desconectada" && !receipt.leadId) return { estado: "cancelado", motivo: "pagina_desconectada" }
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
    const proof = receipt.leadId && !receipt.origemPendente ? false : claimsProof(stored.configuracao, read.data)
    const { form, confirmada } = await freshStructure(stored, token, proof, now)
    return { page, form: form as Loaded["form"], leadgenId, submission: read.data, provaPendente: proof && !confirmada }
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
    const identity = await identifyPerson(companyId, mapped.pessoa)
    if (!identity.ok) return identity.motivo === "opt_out" ? { estado: "opt_out", motivo: "opt_out" } : { estado: "identificacao", motivo: identity.motivo, campos: invalid }
    if (!(await hasDestination(form, identity))) return { estado: "destino", motivo: "vendedor_indisponivel" }
    await holdReceipt(receipt)
    const pessoa = await savePerson(ctx, mapped.pessoa, identity, config.filialId ? String(config.filialId) : null)
    const pendentes = [...new Set([...invalid, ...pessoa.pendentes])]
    const opened = await openOpportunity({ receipt, form, pessoa, camposPendentes: pendentes, now })
    return opened ? { criado: opened.criado, pendentes } : { estado: "destino", motivo: "vendedor_indisponivel" }
}

const CONTACT_LABELS: readonly string[] = [FIXED_TARGET_LABELS.celular, FIXED_TARGET_LABELS.telefone]

/**
 * Ficha pendente de uma oportunidade já criada: aplica só o que ficou pendente, e só se as respostas ainda identificarem
 * o cliente dela. Outra pessoa (mapeamento ou cadastro mudou) ou opt-out interrompem sem gravar nada.
 */
async function completePending(receipt: IMarketingMetaReceipt, { form, submission }: Loaded): Promise<{ pendentes: string[]; motivo: ReceiptReason | null }> {
    const { camposPendentes } = receipt
    if (camposPendentes.length === 0) return { pendentes: [], motivo: null }
    const waiting = { pendentes: camposPendentes, motivo: null }
    if (structureChanges(form, form.configuracao).length > 0) return waiting
    const companyId = String(receipt.companyId)
    const lead = (await Lead.findOne({ ...leadOrSurvivor(receipt.leadId!), companyId: receipt.companyId }).select("clientId").lean()) as Pick<ILead, "clientId"> | null
    const mapped = mapAnswers(form, form.configuracao, submission.respostas, await getActiveCustomFields(companyId, "clientes"))
    const identity = await identifyPerson(companyId, mapped.pessoa)
    if (!identity.ok && identity.motivo === "opt_out") return { pendentes: [], motivo: "opt_out_ficha" }
    if (!lead?.clientId) return waiting
    if (!identity.ok || String(identity.client?._id) !== String(lead.clientId)) return { pendentes: camposPendentes, motivo: "identidade_divergente" }
    const ctx = await systemCompanyContext(companyId, LEAD_ADS_ACTOR)
    if (!ctx) return waiting
    await holdReceipt(receipt)
    const refused = await completeClient(ctx, identity.client!, mapped.pessoa, camposPendentes)
    const invalid = mapped.itens.filter((item) => item.situacao === "invalido").map((item) => item.destino)
    return { pendentes: camposPendentes.filter((label) => refused.includes(label) || invalid.includes(label) || (CONTACT_LABELS.includes(label) && !identity.contactId)), motivo: null }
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

/**
 * A página pode ter sido reconectada enquanto a consulta antiga ainda corria: a reconexão não encontrou este recebimento
 * parado, então quem o parou confere de novo. Com a mesma credencial, só volta à fila se a página voltou a operar.
 */
async function resumeIfRenewed(receipt: IMarketingMetaReceipt, consulted: IMarketingMetaPage | null, motivo: ReceiptReason, now: Date): Promise<void> {
    const page = (await MarketingMetaPage.findOne({ companyId: receipt.companyId, pageId: receipt.pageId }).lean()) as IMarketingMetaPage | null
    const renewed = page?.accessToken?.ct !== consulted?.accessToken?.ct
    if (page?.estado !== "operacional" || (motivo === "lead_indisponivel" && !renewed)) return
    await MarketingMetaReceipt.updateOne({ _id: receipt._id, companyId: receipt.companyId, estado: "reconexao", token: null }, { $set: { estado: "retentativa", proximaEm: now, tentativas: 0 } })
}

async function processReceipt(claimed: IMarketingMetaReceipt, now: Date): Promise<void> {
    let receipt = claimed
    const log = loggerFor({ companyId: String(receipt.companyId), module: "marketing" })
    try {
        if (await leadAdsUnavailable(String(receipt.companyId))) return await finish(receipt, { retry: "marketing_indisponivel" }, now)
        const page = (await MarketingMetaPage.findOne({ companyId: receipt.companyId, pageId: receipt.pageId }).lean()) as IMarketingMetaPage | null
        const loaded = await load(receipt, page, now)
        if (isOutcome(loaded)) {
            await finish(receipt, loaded, now)
            if ("estado" in loaded && loaded.estado === "reconexao" && !receipt.leadId) await resumeIfRenewed(receipt, page, loaded.motivo, now)
            return
        }
        let ficha: { pendentes: string[]; motivo: ReceiptReason | null }
        if (receipt.leadId) ficha = await completePending(receipt, loaded)
        else {
            const resolved = await resolve(receipt, loaded, now)
            if (isOutcome(resolved)) return await finish(receipt, resolved, now)
            countOpportunity(receipt, resolved.criado, new Date())
            ficha = { pendentes: resolved.pendentes, motivo: null }
            receipt = (await MarketingMetaReceipt.findOne({ _id: receipt._id, companyId: receipt.companyId }).lean()) as IMarketingMetaReceipt
        }
        const saved = { camposPendentes: ficha.pendentes, motivo: ficha.motivo }
        if (receipt.origemPendente && loaded.provaPendente) {
            // A oportunidade já está no funil; a autorização espera a Meta confirmar o texto da caixa.
            await release(receipt, { ...saved, proximaEm: nextAttempt(receipt.tentativas, now) })
            return
        }
        const manterId = ficha.pendentes.length > 0
        if (receipt.origemPendente) await associateSubmission({ receipt, form: loaded.form, paginaNome: loaded.page.nome, leadgenId: loaded.leadgenId, submission: loaded.submission, manterId }, now)
        await release(receipt, { ...saved, tentativas: 0, ...(manterId ? {} : { leadgenId: null }) })
        log.info({ recebimentoId: String(receipt._id), leadId: String(receipt.leadId), criado: receipt.criado }, "[lead-ads] Recebimento concluído")
    } catch (error) {
        if (error instanceof LostReceiptError) return
        // Só o tipo do erro: a mensagem pode trazer a resposta da pessoa.
        log.error({ recebimentoId: String(receipt._id), erro: error instanceof Error ? error.name : "desconhecido", code: (error as { code?: unknown })?.code }, "[lead-ads] Falha ao processar o recebimento: a rotina tenta de novo")
        await finish(receipt, { retry: "falha_temporaria" }, now)
    } finally {
        await publishReceiptsUpdated(String(receipt.companyId), receipt.leadId).catch(() => undefined)
    }
}

/** Acabou o prazo de recuperação ou o do controle de repetição. */
export async function expireReceipts(now = new Date()): Promise<number> {
    const due = { $and: [{ leadgenId: { $ne: null }, gravandoAte: { $not: { $gt: now } } }, overdueReceipts(await getRetentionPolicy(), now)] }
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
