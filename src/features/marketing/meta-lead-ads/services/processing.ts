import { randomUUID } from "crypto"
import { dbConnect } from "@/lib/db"
import { MarketingMetaForm, type IMarketingMetaForm, type IMetaFormConfig } from "@/lib/db/models/MarketingMetaForm"
import { MarketingMetaPage, type IMarketingMetaPage } from "@/lib/db/models/MarketingMetaPage"
import { MarketingMetaReceipt, type IMarketingMetaReceipt, type IMetaPendingField } from "@/lib/db/models/MarketingMetaReceipt"
import { Lead, type ILead } from "@/lib/db/models/Lead"
import type { JoinedWrite } from "@/lib/db/joined-write"
import { createAuditContext } from "@/lib/db/plugins/audit.plugin"
import { systemCompanyContext } from "@/lib/auth/system-context"
import { decryptSecret } from "@/lib/crypto/secretBox"
import { runAfterResponse } from "@/lib/after-response"
import { loggerFor } from "@/lib/logger"
import { getActiveCustomFields } from "@/features/custom-fields/services/custom-field-service"
import { resumeContactLink, settleContactLink } from "@/features/conversations/services/conversation-service"
import { leadOrSurvivor } from "@/features/funnel/utils/absorbed-lead"
import { getRetentionPolicy } from "../../services/policy-service"
import { LEAD_ADS, LEAD_ADS_ACTOR, type ReceiptReason, type ReceiptState } from "../constants"
import { readForm, readSubmission, type MetaSubmission } from "../graph/api"
import type { LeadGraphFailure } from "../graph/client"
import { mapAnswers, structureChanges, targetLabel } from "../utils/mapping"
import { overdueReceipts, recoverableReceipts } from "../utils/retention"
import { heldReceipt, openOpportunity, LostReceiptError } from "./commercial"
import { leadAdsUnavailable, markPageForReconnection } from "./connection-service"
import { destinationIssue } from "./destination"
import { publishReceiptsUpdated } from "./events"
import { associateSubmission, claimsProof } from "./origin"
import { keepPendingLinks } from "./pending-links"
import { identifyPerson } from "./person"
import { completeRecord } from "./record"
import { countOpportunity, countPending, countRead } from "./telemetry"

/**
 * Fila dos formulários da Meta (ZC-96, 3.6), no próprio processo e com o estado no banco. A reserva (`token` e
 * `proximaEm`) vence sozinha: um reinício no meio só atrasa o recebimento. Com `leadId` gravado, a retomada completa a
 * ficha e a origem, sem passar outra vez pela criação.
 */
type Outcome = { estado: ReceiptState; motivo: ReceiptReason; campos?: string[] } | { retry: ReceiptReason }

/** O recebimento reservado e como ele estava antes, para devolvê-lo sem deixar rastro. */
type Reserved = IMarketingMetaReceipt & { antes: Pick<IMarketingMetaReceipt, "estado" | "proximaEm" | "tentativas"> }

async function reserve(where: object, now: Date, set: { estado?: ReceiptState } = {}): Promise<Reserved | null> {
    const reserva = { token: randomUUID(), proximaEm: new Date(now.getTime() + LEAD_ADS.reservaMs), ...set }
    const before = (await MarketingMetaReceipt.findOneAndUpdate(where, { $set: reserva, $inc: { tentativas: 1 } }, { returnDocument: "before", sort: { proximaEm: 1 } }).lean()) as IMarketingMetaReceipt | null
    if (!before) return null
    const { estado, proximaEm, tentativas } = before
    return { ...before, ...reserva, tentativas: tentativas + 1, antes: { estado, proximaEm, tentativas } }
}

/** A execução ainda pode começar trabalho? Quem processa um recebimento avulso não tem esse limite. */
type InTime = () => boolean
const semLimite: InTime = () => true

/** O que houve na vez de uma fila. `devolvido` = o tempo acabou durante a reserva, antes de começar. */
type Turn = "vazia" | "feito" | "devolvido"

/** Novos e retomadas se alternam a cada reserva, também entre execuções: muito movimento em um não deixa o outro sem vez. */
let retomadaPrimeiro = false

/** O item, ou só o vínculo dele, que ficou sem a sua vez por falta de tempo: a execução seguinte o reserva antes de qualquer outro. */
let devolvido: IMarketingMetaReceipt["_id"] | null = null

async function giveBack(receipt: Reserved): Promise<void> {
    await release(receipt, receipt.antes)
    devolvido = receipt._id
}

async function claim(now: Date, id?: IMarketingMetaReceipt["_id"]): Promise<Reserved | null> {
    const due = { ...(id ? { _id: id } : {}), proximaEm: { $lte: now }, ...recoverableReceipts(await getRetentionPolicy(), now), leadgenId: { $ne: null }, soVinculo: { $ne: true } }
    const fresh = () => reserve({ ...due, leadId: null }, now, { estado: "processando" })
    const resumed = () => reserve({ ...due, leadId: { $ne: null } }, now)
    const [first, second] = retomadaPrimeiro ? [resumed, fresh] : [fresh, resumed]
    if (!id) retomadaPrimeiro = !retomadaPrimeiro
    return (await first()) ?? (await second())
}

/**
 * Conclui a carteira e os avisos do vínculo gravado por este recebimento, se ainda houver tempo para começar. É o ÚNICO
 * lugar que tira a marca, e só com a reserva em mãos: quem a perdeu deixa a marca para o próximo. `junto` = o que muda na
 * mesma gravação: sem a marca, quem só tinha o vínculo não está em nenhuma fila que solte a reserva depois de uma queda.
 */
async function settleLink(receipt: IMarketingMetaReceipt, inTime: InTime, junto: Record<string, unknown> = {}): Promise<"concluido" | "falhou" | "sem_tempo"> {
    try {
        const own = { _id: receipt._id, companyId: receipt.companyId, token: receipt.token }
        const vinculoContatoId = (await MarketingMetaReceipt.findOne(own).select("vinculoContatoId").lean())?.vinculoContatoId
        if (!vinculoContatoId) return "concluido"
        const ctx = await systemCompanyContext(String(receipt.companyId), LEAD_ADS_ACTOR)
        if (!ctx) return "falhou"
        if (!inTime()) {
            devolvido = receipt._id
            return "sem_tempo"
        }
        await settleContactLink(ctx, vinculoContatoId)
        await MarketingMetaReceipt.updateOne({ ...own, vinculoContatoId }, { $set: { ...junto, vinculoContatoId: null } })
        return "concluido"
    } catch (error) {
        loggerFor({ companyId: String(receipt.companyId), module: "marketing" }).error(
            { recebimentoId: String(receipt._id), erro: error instanceof Error ? error.name : "desconhecido" },
            "[lead-ads] Falha ao concluir o vínculo: a rotina tenta de novo",
        )
        return "falhou"
    }
}

/**
 * O próximo vínculo por concluir de quem não passa mais por `claim`: ficha pronta ou à espera de
 * correção (`soVinculo`), prazo encerrado ou dados eliminados.
 * `atrasado` = o que ficou sem tempo na execução anterior: vai sozinho, mesmo que o recebimento ainda espere a Meta, cuja
 * agenda não muda. Sem isso, uma consulta sempre lenta deixaria a carteira para depois todas as vezes.
 */
async function settleNextLink(now: Date, id?: IMarketingMetaReceipt["_id"], inTime = semLimite, atrasado = false): Promise<Turn> {
    const due = { ...(id ? { _id: id } : {}), proximaEm: { $lte: now }, vinculoContatoId: { $ne: null }, $or: [{ leadgenId: null }, { soVinculo: true }, overdueReceipts(await getRetentionPolicy(), now)] }
    const livre = { _id: id, vinculoContatoId: { $ne: null }, $or: [{ token: null }, { proximaEm: { $lte: now } }] }
    const receipt = await reserve(atrasado ? livre : due, now)
    if (!receipt) return "vazia"
    const esperaMeta = atrasado && receipt.leadgenId && !receipt.soVinculo
    const settled = await settleLink(receipt, inTime, { token: null, soVinculo: false, ...(esperaMeta ? receipt.antes : { proximaEm: null }) })
    if (settled === "sem_tempo") {
        await giveBack(receipt)
        return "devolvido"
    }
    if (settled === "falhou") await release(receipt, esperaMeta ? receipt.antes : { proximaEm: nextAttempt(receipt.tentativas, now) })
    return "feito"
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

/** `null` = o tempo da execução acabou antes de consultar a Meta. A resposta e a estrutura do formulário são uma consulta só. */
async function load(receipt: IMarketingMetaReceipt, page: IMarketingMetaPage | null, now: Date, inTime: InTime): Promise<Loaded | Outcome | null> {
    const where = { companyId: receipt.companyId, pageId: receipt.pageId }
    if (page?.estado === "desconectada" && !receipt.leadId) return { estado: "cancelado", motivo: "pagina_desconectada" }
    if (page?.estado !== "operacional" || !page.accessToken) return { estado: "reconexao", motivo: "pagina_desconectada" }
    const stored = (await MarketingMetaForm.findOne({ ...where, formId: receipt.formId }).lean()) as IMarketingMetaForm | null
    if (!stored?.configuracao) return { estado: "mapeamento", motivo: "formulario_sem_configuracao" }
    const token = decryptSecret(page.accessToken)
    const leadgenId = decryptSecret(receipt.leadgenId!)
    if (!inTime()) return null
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

/** A pessoa das respostas e a situação de cada pergunta, na ordem do mapeamento atual. */
async function readAnswers({ form, submission }: Loaded, companyId: string) {
    const fields = await getActiveCustomFields(companyId, "clientes")
    const { pessoa, itens } = mapAnswers(form, form.configuracao, submission.respostas, fields)
    return {
        pessoa,
        respostas: form.configuracao.campos.map(({ pergunta, destino }, index) => ({ pergunta, destino, situacao: itens[index]!.situacao })),
        labels: (items: readonly Pick<IMetaPendingField, "destino">[]) => [...new Set(items.map((item) => targetLabel(item.destino, fields)))],
    }
}

const toPending = ({ pergunta, destino }: IMetaPendingField): IMetaPendingField => ({ pergunta, destino })

/** Resolve a oportunidade; a reserva continua, para a ficha e a origem. */
async function resolve(receipt: IMarketingMetaReceipt, loaded: Loaded, at: () => Date): Promise<{ leadId: IMarketingMetaReceipt["_id"]; criado: boolean } | Outcome> {
    const companyId = String(receipt.companyId)
    const { form } = loaded
    const changed = structureChanges(form, form.configuracao)
    if (changed.length > 0) return { estado: "mapeamento", motivo: "estrutura_alterada", campos: changed }
    const issue = await destinationIssue(companyId, form.configuracao)
    if (issue) return { estado: "destino", motivo: issue }
    const { pessoa, respostas, labels } = await readAnswers(loaded, companyId)
    // Toda resposta começa pendente: só a ficha gravada a tira daqui.
    const fichaPendente = respostas.filter((item) => item.situacao !== "vazio").map(toPending)
    const opened = await openOpportunity({ receipt, form, pessoa, fichaPendente, camposPendentes: labels(fichaPendente), at })
    if (opened.ok) return { leadId: opened.leadId, criado: opened.criado }
    if (opened.motivo === "opt_out") return { estado: "opt_out", motivo: "opt_out" }
    if (opened.motivo === "vendedor_indisponivel") return { estado: "destino", motivo: opened.motivo }
    return { estado: "identificacao", motivo: opened.motivo, campos: labels(respostas.filter((item) => item.situacao === "invalido")) }
}

type RecordState = Pick<IMarketingMetaReceipt, "fichaPendente" | "camposPendentes"> & { motivo: ReceiptReason | null }

/**
 * Ficha de uma oportunidade já criada: aplica só as perguntas pendentes, no destino do mapeamento atual, e só se as
 * respostas ainda identificarem a pessoa dela. Outra pessoa (mapeamento ou cadastro mudou) ou opt-out interrompem sem
 * gravar nada. Pergunta tirada do mapeamento foi dispensada por quem configurou.
 */
async function completePending(receipt: IMarketingMetaReceipt, loaded: Loaded, at: () => Date): Promise<RecordState> {
    const { fichaPendente, camposPendentes } = receipt
    const waiting = { fichaPendente, camposPendentes, motivo: null }
    if (fichaPendente.length === 0 || structureChanges(loaded.form, loaded.form.configuracao).length > 0) return waiting
    const companyId = String(receipt.companyId)
    const survivor = { ...leadOrSurvivor(receipt.leadId!), companyId: receipt.companyId }
    const lead = (await Lead.findOne(survivor).select("clientId contactId filialId").lean()) as Pick<ILead, "clientId" | "contactId" | "filialId"> | null
    if (!lead) return waiting
    const { pessoa, respostas, labels } = await readAnswers(loaded, companyId)
    const identity = await identifyPerson(companyId, pessoa)
    if (!identity.ok && identity.motivo === "opt_out") return { fichaPendente: [], camposPendentes: [], motivo: "opt_out_ficha" }
    // Lead ainda sem cliente: vale o contato, mesmo já vinculado (o vínculo pode ter parado antes de chegar ao lead).
    const same = identity.ok && (lead.clientId ? String(identity.client?._id) === String(lead.clientId) : String(identity.contactId) === String(lead.contactId))
    if (!identity.ok || !same) return { ...waiting, motivo: "identidade_divergente" }
    const ctx = await systemCompanyContext(companyId, LEAD_ADS_ACTOR)
    if (!ctx) return waiting
    const current = respostas.filter((item) => item.situacao !== "vazio" && fichaPendente.some(({ pergunta }) => pergunta === item.pergunta))
    // Reserva e prazo valem na hora de cada gravação: a limpeza disputa o mesmo recebimento e desfaz quem chega depois.
    const hold: JoinedWrite = async (session, contatoVinculado) => {
        const now = at()
        const held = await MarketingMetaReceipt.updateOne(await heldReceipt(receipt, now), { $set: { proximaEm: new Date(now.getTime() + LEAD_ADS.reservaMs), ...(contatoVinculado ? { vinculoContatoId: contatoVinculado } : {}) } }, { session })
        if (held.matchedCount === 0) throw new LostReceiptError()
    }
    await hold(undefined)
    if (identity.client && identity.contactId) await resumeContactLink(ctx, identity.contactId, identity.client, hold)
    const saved = await completeRecord(ctx, { lead, identity, pessoa, pendentes: current.filter((item) => item.situacao === "aplicado").map(toPending), juntoCom: hold })
    const own = { _id: receipt._id, companyId: receipt.companyId }
    if (saved.contactId) {
        await Lead.updateOne({ $and: [survivor, { contactId: null }] }, { $set: { contactId: saved.contactId }, _auditContext: createAuditContext(LEAD_ADS_ACTOR.id) })
        await MarketingMetaReceipt.updateOne({ ...own, contactId: null }, { $set: { contactId: saved.contactId } })
    }
    if (saved.client) await MarketingMetaReceipt.updateOne({ ...own, clientId: null }, { $set: { clientId: saved.client._id } })
    const pendentes = current.filter((item) => item.situacao === "invalido" || saved.pendentes.some(({ pergunta }) => pergunta === item.pergunta)).map(toPending)
    return { fichaPendente: pendentes, camposPendentes: labels(pendentes), motivo: null }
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

/** `false` = devolvido à fila como estava, porque o tempo da execução acabou antes da consulta à Meta. */
async function processReceipt(claimed: Reserved, now: Date, inTime = semLimite): Promise<boolean> {
    let receipt: IMarketingMetaReceipt = claimed
    /** Vínculo que já veio por concluir e ainda não teve a sua vez aqui. */
    let vinculoAnterior = Boolean(receipt.vinculoContatoId)
    const started = Date.now()
    /** A hora de agora: o prazo pode acabar enquanto a Meta responde. */
    const at = () => new Date(now.getTime() + Date.now() - started)
    const log = loggerFor({ companyId: String(receipt.companyId), module: "marketing" })
    try {
        const unavailable = await leadAdsUnavailable(String(receipt.companyId))
        const page = (await MarketingMetaPage.findOne({ companyId: receipt.companyId, pageId: receipt.pageId }).lean()) as IMarketingMetaPage | null
        const loaded = unavailable ? ({ retry: "marketing_indisponivel" } as const) : await load(receipt, page, now, inTime)
        if (!loaded) {
            await giveBack(claimed)
            return false
        }
        // Vale mesmo com a página fora do ar. Vem depois da consulta: avisos lentos não gastam o tempo dela, e se falhar a
        // ficha e a origem seguem assim mesmo. Sem tempo para começar, a marca fica e o recebimento continua agendado.
        if (vinculoAnterior) await settleLink(receipt, inTime)
        vinculoAnterior = false
        if (isOutcome(loaded)) {
            await finish(receipt, loaded, now)
            if ("estado" in loaded && loaded.estado === "reconexao" && !receipt.leadId) await resumeIfRenewed(receipt, page, loaded.motivo, now)
            return true
        }
        if (!receipt.leadId) {
            const resolved = await resolve(receipt, loaded, at)
            if (isOutcome(resolved)) {
                await finish(receipt, resolved, now)
                return true
            }
            countOpportunity(receipt, resolved.criado, new Date())
            receipt = { ...receipt, leadId: resolved.leadId }
            const resolvido = (await MarketingMetaReceipt.findOne({ _id: receipt._id, companyId: receipt.companyId }).lean()) as IMarketingMetaReceipt | null
            receipt = { ...receipt, ...resolvido, token: claimed.token }
        }
        const ficha = await completePending(receipt, loaded, at)
        // Gravado já: o que a origem encontrar pela frente não desfaz o que a ficha recebeu.
        await MarketingMetaReceipt.updateOne({ _id: receipt._id, companyId: receipt.companyId, token: receipt.token }, { $set: ficha })
        const settled = await settleLink(receipt, inTime)
        if (receipt.origemPendente && loaded.provaPendente) {
            // A oportunidade já está no funil; a autorização espera a Meta confirmar o texto da caixa.
            await release(receipt, { ...ficha, proximaEm: nextAttempt(receipt.tentativas, now) })
            return true
        }
        const manterId = ficha.fichaPendente.length > 0
        if (receipt.origemPendente) await associateSubmission({ receipt, form: loaded.form, paginaNome: loaded.page.nome, leadgenId: loaded.leadgenId, submission: loaded.submission, manterId }, at())
        // Faltou tempo, e não houve falha: a próxima execução já pode concluir o vínculo.
        const link = settled === "falhou" ? { proximaEm: nextAttempt(receipt.tentativas, now) } : { tentativas: 0, ...(settled === "sem_tempo" ? { proximaEm: now } : {}) }
        await release(receipt, { ...ficha, ...link, ...(manterId ? { soVinculo: settled !== "concluido" } : { leadgenId: null }) })
        log.info({ recebimentoId: String(receipt._id), leadId: String(receipt.leadId), criado: receipt.criado }, "[lead-ads] Recebimento concluído")
    } catch (error) {
        if (error instanceof LostReceiptError) return true
        // Só o tipo do erro: a mensagem pode trazer a resposta da pessoa.
        log.error({ recebimentoId: String(receipt._id), erro: error instanceof Error ? error.name : "desconhecido", code: (error as { code?: unknown })?.code }, "[lead-ads] Falha ao processar o recebimento: a rotina tenta de novo")
        if (vinculoAnterior) await settleLink(receipt, inTime)
        await finish(receipt, { retry: "falha_temporaria" }, now)
    } finally {
        await publishReceiptsUpdated(String(receipt.companyId), receipt.leadId).catch(() => undefined)
    }
    return true
}

/** Acabou o prazo de recuperação ou o do controle de repetição. */
export async function expireReceipts(now = new Date()): Promise<number> {
    const due = { $and: [{ leadgenId: { $ne: null } }, overdueReceipts(await getRetentionPolicy(), now)] }
    const cleared = { leadgenId: null, proximaEm: null, token: null, origemPendente: false }
    const expired = await MarketingMetaReceipt.updateMany({ ...due, leadId: null }, { $set: { ...cleared, estado: "expirado", motivo: "prazo_encerrado", camposPendentes: [], resolvidaEm: now } })
    for (let i = 0; i < expired.modifiedCount; i++) countPending(null, "prazo_encerrado")
    await MarketingMetaReceipt.updateMany({ ...due, leadId: { $ne: null } }, { $set: cleared })
    await keepPendingLinks({}, now)
    await MarketingMetaReceipt.deleteMany({ apagarEm: { $lte: now } })
    return expired.modifiedCount
}

let running: Promise<number> | null = null

/** Vínculos e recebimentos se alternam, também entre execuções: um só, lento, pode gastar o tempo todo de uma delas. */
let vezDoVinculo = true

/** Cada fila tem o seu limite por execução, e nada começa depois do prazo: o que a reserva demorou a trazer volta à fila. */
async function drain(): Promise<number> {
    await dbConnect()
    const deadline = Date.now() + LEAD_ADS.orcamentoMs
    const inTime = () => Date.now() < deadline
    let links = 0
    let done = 0
    // Duas vezes seguidas sem trabalho: as duas filas acabaram ou chegaram ao limite.
    for (let idle = 0; idle < 2 && inTime(); ) {
        const linkTurn = vezDoVinculo
        const volta = devolvido
        devolvido = null
        vezDoVinculo = !vezDoVinculo
        let turn: Turn = "vazia"
        if (linkTurn) {
            if (volta) turn = await settleNextLink(new Date(), volta, inTime, true)
            if (turn === "vazia" && links < LEAD_ADS.lote) turn = await settleNextLink(new Date(), undefined, inTime)
            if (turn === "feito") links += 1
        } else {
            const receipt = (volta && (await claim(new Date(), volta))) ?? (done < LEAD_ADS.lote ? await claim(new Date()) : null)
            // Depois deste, a preferência é do outro lado, tenha ele vindo ou não do lado preferido.
            if (receipt) retomadaPrimeiro = !receipt.leadId
            if (receipt) turn = (await processReceipt(receipt, new Date(), inTime)) ? "feito" : "devolvido"
            if (turn === "feito") done += 1
        }
        if (turn === "devolvido") {
            // Não teve a sua vez: é o primeiro da próxima execução, com o tempo inteiro.
            vezDoVinculo = linkTurn
            break
        }
        idle = turn === "feito" ? 0 : idle + 1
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
    else await settleNextLink(now, id)
}

export const kickLeadAdsQueue = () => runAfterResponse("lead-ads", runLeadAdsQueue)
