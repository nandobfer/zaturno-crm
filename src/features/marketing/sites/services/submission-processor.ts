import { randomUUID } from "node:crypto"
import type { Types } from "mongoose"
import { decryptSecret } from "@/lib/crypto/secretBox"
import { MarketingForm, type IMarketingForm } from "@/lib/db/models/MarketingForm"
import { MarketingSubmission, type IMarketingSubmission } from "@/lib/db/models/MarketingSubmission"
import type { ILead } from "@/lib/db/models/Lead"
import { observeFormRecovery, observeFormResult } from "@/lib/analytics/metrics"
import { loggerFor } from "@/lib/logger"
import { columnOf } from "@/features/funnel/board"
import { getFunnelBoard } from "@/features/funnel/services/funnel-board-service"
import { createLead, findLeadCreatedBySubmission, findOpenLead } from "@/features/funnel/services/lead-creation-service"
import { newMarker } from "../../conversions/marker"
import { SUBMISSION_PROCESSING, type PendingReason } from "../constants"
import type { SubmissionFields } from "../schemas"
import { publishSubmissionChange } from "./site-events"
import { createFormContact, isBranchUsable, resolveContact } from "./contact-resolution"
import { associateWebOrigin } from "./web-attribution"

/**
 * Processamento do envio (ZC-94) em etapas gravadas: contato, oportunidade e origem. Cada etapa pode repetir. O lead
 * criado guarda o envio (`submissaoOrigemId`, único): a retomada volta a ele mesmo encerrado ou mesclado.
 */
interface Commercial {
    lead: ILead
    criado: boolean
    contactId: Types.ObjectId
}
type Outcome = { tipo: "lead"; dados: Commercial } | { tipo: "pendente"; motivo: PendingReason } | { tipo: "bloqueada" }

const RELEASED = { token: null, reservadaAte: null } as const
const DISCARD_ORIGIN = { "atribuicao.estado": "descartada", "atribuicao.dados": null } as const

async function commercial(submission: IMarketingSubmission, form: IMarketingForm, fields: SubmissionFields): Promise<Outcome> {
    const companyId = String(submission.companyId)
    const resolution = await resolveContact(submission.companyId, fields, submission.contatoEscolhidoId)
    if (resolution.tipo === "pendente") return { tipo: "pendente", motivo: resolution.motivo }
    if (resolution.tipo === "bloqueado") return { tipo: "bloqueada" }
    const client = resolution.tipo === "encontrado" ? resolution.client : null
    if (resolution.tipo === "encontrado") {
        const open = await findOpenLead(companyId, client ? { clientId: client._id } : { contactId: resolution.contact._id })
        if (open) return { tipo: "lead", dados: { lead: open, criado: String(open.submissaoOrigemId ?? "") === String(submission._id), contactId: resolution.contact._id } }
    }
    // O destino é conferido antes de criar qualquer registro.
    if (!client && !(await isBranchUsable(submission.companyId, form.filialId))) return { tipo: "pendente", motivo: "filial_invalida" }
    const column = columnOf(await getFunnelBoard(companyId), form.etapa)
    if (!column || column.tipo !== "andamento" || !column.permiteCriacao) return { tipo: "pendente", motivo: "etapa_invalida" }
    const contact = resolution.tipo === "encontrado" ? resolution.contact : await createFormContact(submission.companyId, resolution.celular, fields, form.filialId)
    const { lead } = await createLead({
        companyId,
        etapa: form.etapa,
        clientId: client?._id ?? null,
        contactId: contact._id,
        filialId: client ? client.filialId : form.filialId,
        responsavelId: client?.vendedorId ?? null,
        submissaoOrigemId: submission._id,
        origem: "formulario",
        userId: null,
    })
    return { tipo: "lead", dados: { lead, criado: String(lead.submissaoOrigemId ?? "") === String(submission._id), contactId: contact._id } }
}

async function resolveOpportunity(submission: IMarketingSubmission): Promise<Outcome> {
    const original = await findLeadCreatedBySubmission(String(submission.companyId), submission._id)
    const known = original?.contactId ?? submission.contactId
    if (original && known) return { tipo: "lead", dados: { lead: original, criado: true, contactId: known } }
    const form = (await MarketingForm.findOne({ _id: submission.formId, companyId: submission.companyId }).lean()) as IMarketingForm | null
    if (!form || !submission.dados) throw new Error("Envio sem formulário ou sem dados para processar")
    return commercial(submission, form, JSON.parse(decryptSecret(submission.dados)) as SubmissionFields)
}

/** Grava só enquanto a reserva é desta execução. */
async function advance(submission: IMarketingSubmission, changes: Record<string, unknown>): Promise<IMarketingSubmission> {
    const saved = (await MarketingSubmission.findOneAndUpdate({ _id: submission._id, companyId: submission.companyId, token: submission.token }, { $set: changes }, { returnDocument: "after" }).lean()) as IMarketingSubmission | null
    if (!saved) throw new Error("A reserva do envio expirou durante o processamento")
    return saved
}

/** Mede o fato comercial só na transição gravada; a latência, só no primeiro resultado. */
function measure(submission: IMarketingSubmission, result: Parameters<typeof observeFormResult>[0], reason?: PendingReason): void {
    observeFormResult(result, submission.resultadoEm ? null : submission.recebidaEm, reason)
}

async function run(claimed: IMarketingSubmission, now: Date): Promise<void> {
    let submission = claimed
    if (!submission.leadId) {
        const outcome = await resolveOpportunity(submission)
        const resultadoEm = submission.resultadoEm ?? new Date()
        if (outcome.tipo === "pendente") {
            await advance(submission, { ...RELEASED, estado: "pendente", etapa: "validada", pendencia: outcome.motivo, resultadoEm })
            measure(submission, "pendente", outcome.motivo)
            return
        }
        if (outcome.tipo === "bloqueada") {
            await advance(submission, { ...RELEASED, estado: "bloqueada", etapa: "contato", pendencia: null, dados: null, ...DISCARD_ORIGIN, resultadoEm, concluidaEm: new Date() })
            measure(submission, "bloqueada")
            return
        }
        const { lead, criado, contactId } = outcome.dados
        const before = submission
        // O lead (criado ou reaproveitado) fica gravado antes de qualquer outra etapa; os campos já cumpriram o papel.
        submission = await advance(submission, { leadId: lead._id, criado, contactId, filialId: lead.filialId, etapa: "oportunidade", pendencia: null, dados: null, resultadoEm })
        measure(before, criado ? "nova" : "reaproveitada")
    }
    await associateWebOrigin(submission, now)
    await advance(submission, { ...RELEASED, estado: "concluida", etapa: "concluida", concluidaEm: new Date(), marketing: newMarker(new Date()) })
}

async function fail(submission: IMarketingSubmission, error: unknown, now: Date): Promise<void> {
    const log = loggerFor({ companyId: String(submission.companyId), module: "marketing" })
    const tentativas = submission.tentativas + 1
    const exhausted = tentativas >= SUBMISSION_PROCESSING.maxTentativas
    const espera = Math.min(SUBMISSION_PROCESSING.esperaInicialMs * 2 ** (tentativas - 1), SUBMISSION_PROCESSING.esperaMaximaMs)
    const current = (await MarketingSubmission.findOne({ _id: submission._id, companyId: submission.companyId }).select("leadId").lean()) as Pick<IMarketingSubmission, "leadId"> | null
    // Esgotado: com o lead gravado, só a origem se perde; sem ele, uma pessoa decide.
    const final = !exhausted ? {} : current?.leadId ? { estado: "concluida", etapa: "concluida", ...DISCARD_ORIGIN, concluidaEm: now, marketing: newMarker(now) } : { estado: "pendente", pendencia: "falha_processamento", resultadoEm: submission.resultadoEm ?? now }
    const saved = await MarketingSubmission.updateOne({ _id: submission._id, companyId: submission.companyId, token: submission.token }, { $set: { ...RELEASED, tentativas, proximaEm: new Date(now.getTime() + espera), ...final } })
    if (exhausted && saved.modifiedCount > 0 && !current?.leadId) measure(submission, "pendente", "falha_processamento")
    log[exhausted ? "error" : "warn"]({ err: error, submissionId: String(submission._id), tentativas }, exhausted ? "[marketing] Envio de formulário: tentativas esgotadas" : "[marketing] Envio de formulário pendente: a rotina retoma")
}

/** Nunca lança: o envio já está gravado e a rotina retoma o que falhar. Devolve se terminou sem erro. */
export async function processSubmission(submissionId: Types.ObjectId, companyId: Types.ObjectId, options: { now?: Date; recovering?: boolean } = {}): Promise<boolean> {
    const now = options.now ?? new Date()
    let claimed: IMarketingSubmission | null = null
    try {
        claimed = (await MarketingSubmission.findOneAndUpdate(
            { _id: submissionId, companyId, estado: "processando", $or: [{ reservadaAte: null }, { reservadaAte: { $lte: now } }] },
            { $set: { token: randomUUID(), reservadaAte: new Date(now.getTime() + SUBMISSION_PROCESSING.reservaMs) } },
            { returnDocument: "after" },
        ).lean()) as IMarketingSubmission | null
        if (!claimed) return true
        await run(claimed, now)
        if (options.recovering) observeFormRecovery("success")
        await publishSubmissionChange(claimed)
        return true
    } catch (error) {
        if (options.recovering) observeFormRecovery("error")
        if (claimed) await fail(claimed, error, now).catch((err: unknown) => loggerFor({ companyId: String(companyId), module: "marketing" }).error({ err }, "[marketing] Falha ao registrar a tentativa do envio"))
        return false
    }
}
