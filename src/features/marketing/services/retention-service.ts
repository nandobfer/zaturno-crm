import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { MARKETING_POLICY_ID, MarketingPolicy, type IMarketingPolicy } from "@/lib/db/models/MarketingPolicy"
import { MarketingConsent, type IMarketingConsent } from "@/lib/db/models/MarketingConsent"
import { MarketingConversion, type IMarketingConversion } from "@/lib/db/models/MarketingConversion"
import { MarketingConversionAttempt } from "@/lib/db/models/MarketingConversionAttempt"
import { MarketingConversionEvidence } from "@/lib/db/models/MarketingConversionEvidence"
import { MarketingGoogleRequest } from "@/lib/db/models/MarketingGoogleRequest"
import { MarketingEvidence } from "@/lib/db/models/MarketingEvidence"
import { MarketingInteraction, type IMarketingInteraction } from "@/lib/db/models/MarketingInteraction"
import { MarketingWebConversionEvidence } from "@/lib/db/models/MarketingWebConversionEvidence"
import { Message } from "@/lib/db/models/Message"
import { recordAudit } from "@/lib/audit/record"
import { SYSTEM_USER } from "@/lib/db/plugins/audit.plugin"
import { logger } from "@/lib/logger"
import { DEFAULT_RETENTION_TERMS, RETENTION_FIELDS } from "../constants"
import { DAY_MS, effectiveExpiry, expiredCondition, reductionsOf, type RetentionPolicy } from "../utils/expiration"
import { clearExpiredAppointmentMarks, closeConversions, deleteConversions } from "../conversions/services/conversion-privacy"
import { recoverSubmissions } from "../sites/services/recovery-service"
import { expireReferences } from "../sites/services/whatsapp-reference-service"
import { closeInteractions } from "./consent-effects"
import { closing } from "./consent-service"
import { publishLeadOrigin } from "./events"
import { refreshLeadOrigin } from "./journey-query"
import { getRetentionPolicy, RETENTION_TARGETS, retentionTargets, ATTEMPT_PATHS, CONVERSION_PATHS } from "./policy-service"
import { expireReceipts } from "../meta-lead-ads/services/processing"
import { recoverPendingOrigins } from "./recovery-service"

/**
 * Rotina de Marketing (ZC-93), em lotes e com o estado no banco: cada passo pode repetir e retomar depois de um reinício.
 * Ela só materializa o que a leitura já respeita — um dado vencido some das telas antes de ser apagado aqui.
 */
const BATCH = 500
const SANITIZE_BATCH = 2000
const TIME_BUDGET_MS = 40_000

/** Grava nos registros antigos o vencimento antecipado pelas reduções confirmadas. */
async function applyReductions(policy: RetentionPolicy): Promise<number> {
    const doc = (await MarketingPolicy.findById(MARKETING_POLICY_ID).lean()) as IMarketingPolicy | null
    if (!doc || doc.aplicadaVersao >= policy.versao) return 0
    let anticipated = 0
    for (const field of RETENTION_FIELDS) {
        for (const { model, paths, where } of retentionTargets(field)) {
            for (const reduction of reductionsOf(policy, field)) {
                const limit = { $add: [`$${paths.marco}`, reduction.dias * DAY_MS] }
                const result = await model.updateMany(
                    { $and: [where, { [paths.versao]: { $lt: reduction.versao } }, { $expr: { $gt: [`$${paths.venceEm}`, limit] } }] } as never,
                    [{ $set: { [paths.venceEm]: limit } }] as never,
                    { updatePipeline: true } as never,
                )
                anticipated += result.modifiedCount
            }
        }
    }
    // Só marca a versão lida: uma alteração feita durante o lote fica para a próxima rodada.
    await MarketingPolicy.updateOne({ _id: MARKETING_POLICY_ID, aplicadaVersao: { $lt: policy.versao } }, { $set: { aplicadaVersao: policy.versao } })
    if (anticipated > 0) await recordAudit({ userId: SYSTEM_USER, entidade: "MarketingPolitica", entidadeId: MARKETING_POLICY_ID, acao: "EXECUTAR", depois: { versao: policy.versao, vencimentosAntecipados: anticipated } })
    return anticipated
}

async function expireConsents(policy: RetentionPolicy, now: Date): Promise<number> {
    const { paths } = RETENTION_TARGETS.validadeAutorizacao
    const rows = (await MarketingConsent.find({ $and: [{ estado: "autorizada" }, expiredCondition(policy, "validadeAutorizacao", paths, now)] }).limit(BATCH).lean()) as IMarketingConsent[]
    for (const row of rows) {
        const em = effectiveExpiry(policy, "validadeAutorizacao", { marco: row.manifestadaEm, venceEm: row.validaAte ?? now, versao: row.politicaVersao })
        // Interações primeiro: se parar aqui, a autorização continua na fila da próxima rodada.
        for (const lead of await closeInteractions(String(row.companyId), [row._id], now)) await publishLeadOrigin(lead)
        for (const lead of await closeConversions(String(row.companyId), [row._id], "autorizacao_expirada")) await publishLeadOrigin(lead)
        await MarketingConsent.updateOne({ _id: row._id, companyId: row.companyId, estado: "autorizada" }, { $set: { estado: "expirada", encerramento: closing(policy, em, null) } })
    }
    return rows.length
}

async function deleteExpired(policy: RetentionPolicy, now: Date): Promise<{ evidencias: number; interacoes: number; comprovantes: number }> {
    const evidences = RETENTION_TARGETS.retencaoEvidencias
    const evidencias = (await MarketingEvidence.deleteMany(expiredCondition(policy, "retencaoEvidencias", evidences.paths, now))).deletedCount

    const journey = RETENTION_TARGETS.retencaoJornada
    const rows = (await MarketingInteraction.find(expiredCondition(policy, "retencaoJornada", journey.paths, now)).select("_id companyId leadId").limit(BATCH).lean()) as Array<Pick<IMarketingInteraction, "_id" | "companyId" | "leadId">>
    if (rows.length > 0) {
        const ids = rows.map((row) => row._id)
        // O resumo já deixa de mostrar o que venceu; a interação sai por último para uma parada no meio poder repetir.
        await MarketingEvidence.deleteMany({ interactionId: { $in: ids } })
        for (const row of new Map(rows.map((item) => [String(item.leadId), item])).values()) {
            const lead = await refreshLeadOrigin(String(row.companyId), row.leadId, { now, policy })
            if (lead) await publishLeadOrigin(lead)
        }
        await MarketingInteraction.deleteMany({ _id: { $in: ids } })
    }

    const receipts = RETENTION_TARGETS.retencaoComprovantes
    const comprovantes = (await MarketingConsent.deleteMany({ $and: [receipts.where, expiredCondition(policy, "retencaoComprovantes", receipts.paths, now)] })).deletedCount
    return { evidencias, interacoes: rows.length, comprovantes }
}

/** Conversões e datas de marco dos compromissos pelo prazo da jornada e tentativas pelo das evidências (ZC-95). */
async function deleteExpiredConversions(policy: RetentionPolicy, now: Date): Promise<number> {
    const {MarketingReconciliation}=await import("@/lib/db/models/MarketingReconciliation")
    await MarketingReconciliation.deleteMany(expiredCondition(policy,"retencaoJornada",{marco:"semana",versao:"politicaVersao",venceEm:"venceEm"},now))
    await MarketingConversionAttempt.deleteMany(expiredCondition(policy, "retencaoEvidencias", ATTEMPT_PATHS, now))
    await MarketingConversionEvidence.deleteMany(expiredCondition(policy, "retencaoEvidencias", CONVERSION_PATHS, now))
    await MarketingWebConversionEvidence.deleteMany(expiredCondition(policy, "retencaoEvidencias", CONVERSION_PATHS, now))
    await MarketingGoogleRequest.deleteMany(expiredCondition(policy, "retencaoEvidencias", ATTEMPT_PATHS, now))
    await clearExpiredAppointmentMarks(policy, now)
    const rows = (await MarketingConversion.find(expiredCondition(policy, "retencaoJornada", CONVERSION_PATHS, now)).select("_id").limit(BATCH).lean()) as Array<Pick<IMarketingConversion, "_id">>
    return deleteConversions(rows.map((row) => row._id))
}

/** Tira das mensagens antigas o id do clique, os links e a descrição do anúncio; percorre a coleção uma vez. */
async function sanitizeLegacyMessages(): Promise<number> {
    await MarketingPolicy.updateOne({ _id: MARKETING_POLICY_ID }, { $setOnInsert: { versao: 0, prazos: { ...DEFAULT_RETENTION_TERMS }, revisoes: [], aplicadaVersao: 0 } }, { upsert: true })
    const state = (await MarketingPolicy.findById(MARKETING_POLICY_ID).lean()) as IMarketingPolicy | null
    if (!state || state.saneamento?.concluidoEm) return 0
    const cursor = state.saneamento?.cursor ?? null
    const rows = (await Message.find(cursor ? { _id: { $gt: cursor } } : {}).sort({ _id: 1 }).limit(SANITIZE_BATCH).select("_id conteudo.origemAnuncio").lean()) as Array<{ _id: Types.ObjectId; conteudo?: { origemAnuncio?: unknown } }>
    const dirty = rows.filter((row) => row.conteudo?.origemAnuncio).map((row) => row._id)
    if (dirty.length > 0) {
        await Message.updateMany(
            { _id: { $in: dirty } },
            { $unset: { "conteudo.origemAnuncio.ctwaClid": "", "conteudo.origemAnuncio.sourceUrl": "", "conteudo.origemAnuncio.body": "", "conteudo.origemAnuncio.thumbnailUrl": "" } },
        )
    }
    const done = rows.length < SANITIZE_BATCH
    await MarketingPolicy.updateOne({ _id: MARKETING_POLICY_ID }, { $set: { saneamento: { cursor: rows.at(-1)?._id ?? cursor, concluidoEm: done ? new Date() : null } } })
    return dirty.length
}

let running: Promise<string> | null = null

async function run(now: Date): Promise<string> {
    await dbConnect()
    const deadline = Date.now() + TIME_BUDGET_MS
    const policy = await getRetentionPolicy()
    const antecipados = await applyReductions(policy)
    const total = { expiradas: 0, evidencias: 0, interacoes: 0, comprovantes: 0, conversoes: 0 }
    for (let more = true; more && Date.now() < deadline; ) {
        const expiradas = await expireConsents(policy, now)
        const deleted = await deleteExpired(policy, now)
        const conversoes = await deleteExpiredConversions(policy, now)
        total.conversoes += conversoes
        total.expiradas += expiradas
        total.evidencias += deleted.evidencias
        total.interacoes += deleted.interacoes
        total.comprovantes += deleted.comprovantes
        more = expiradas === BATCH || deleted.interacoes === BATCH || conversoes === BATCH
    }
    const recovered = await recoverPendingOrigins(now)
    const referencias = await expireReferences(policy, now)
    const formularios = await expireReceipts(now)
    const forms = await recoverSubmissions(policy, now, deadline)
    const saneadas = await sanitizeLegacyMessages()
    const removed = total.evidencias + total.interacoes + total.comprovantes + total.expiradas + total.conversoes
    if (removed > 0) await recordAudit({ userId: SYSTEM_USER, entidade: "MarketingRetencao", entidadeId: MARKETING_POLICY_ID, acao: "EXECUTAR", depois: total })
    logger.info({ antecipados, ...total, ...recovered, envios: forms, referencias, formularios, saneadas }, "[marketing] Rotina de prazos concluída")
    return `Autorizações expiradas: ${total.expiradas}; evidências: ${total.evidencias}; interações: ${total.interacoes}; comprovantes: ${total.comprovantes}; conversões: ${total.conversoes}; origens retomadas: ${recovered.concluidas} (pendentes: ${recovered.pendentes}); envios de formulário retomados: ${forms.retomados} (vencidos: ${forms.descartados}); referências encerradas: ${referencias}; formulários expirados: ${formularios}; mensagens saneadas: ${saneadas}`
}

/** Uma execução por vez no processo (o agendador e a redução recém-confirmada podem coincidir). */
export function runMarketingRoutine(now = new Date()): Promise<string> {
    running ??= run(now).finally(() => {
        running = null
    })
    return running
}
