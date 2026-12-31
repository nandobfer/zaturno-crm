import { encryptSecret } from "@/lib/crypto/secretBox"
import { observeFormReceived } from "@/lib/analytics/metrics"
import { loggerFor } from "@/lib/logger"
import { MarketingForm, type IMarketingForm } from "@/lib/db/models/MarketingForm"
import { MarketingSite, type IMarketingSite } from "@/lib/db/models/MarketingSite"
import { MarketingSubmission, type IMarketingSubmission } from "@/lib/db/models/MarketingSubmission"
import { isCollectionEnabled } from "../../services/settings-service"
import { addDays } from "../../utils/expiration"
import { SUBMISSION_PROCESSING, SUBMISSION_RETENTION, type SubmissionChannel } from "../constants"
import type { SubmissionFields } from "../schemas"
import { phoneOf } from "./contact-resolution"
import { fingerprint } from "./signing"
import { processSubmission } from "./submission-processor"
import type { WebAttribution } from "./web-consent"

/**
 * Recebimento comum do script e da API privada (ZC-94). A identidade do envio é reservada no índice único antes de
 * qualquer efeito comercial; o mesmo envio pelos dois canais, ou repetido, cai no registro que já existe.
 */
export interface ReceiveInput {
    site: IMarketingSite
    form: IMarketingForm
    canal: SubmissionChannel
    submissaoId: string
    campos: SubmissionFields
    atribuicao: WebAttribution | null
    now?: Date
}
export type ReceiveResult = "recebida" | "repetida" | "conflito"

/** O que identifica a pessoa do envio. Diferenças de nome ou de campos opcionais entre os canais não são conflito. */
function contentKey(form: Pick<IMarketingForm, "_id">, fields: SubmissionFields): string {
    const phone = phoneOf(fields)
    const person = "celular" in phone ? phone.celular : (fields.email?.toLowerCase() || fields.telefone || fields.celular || fields.nome || "").trim()
    return `${String(form._id)}:${person}`
}

/** Falha ao avaliar a coleta descarta só a origem. */
async function collectable(companyId: string, atribuicao: WebAttribution | null): Promise<WebAttribution | null> {
    if (!atribuicao) return null
    try {
        return (await isCollectionEnabled(companyId)) ? atribuicao : null
    } catch (error) {
        loggerFor({ companyId, module: "marketing" }).warn({ err: error }, "[marketing] Origem do envio não avaliada: descartada")
        return null
    }
}

const isDuplicate = (error: unknown) => (error as { code?: number }).code === 11000

export async function receiveSubmission(input: ReceiveInput): Promise<ReceiveResult> {
    const { site, form, canal, submissaoId, campos } = input
    const now = input.now ?? new Date()
    const companyId = String(site.companyId)
    const phone = phoneOf(campos)
    const origin = await collectable(companyId, input.atribuicao)
    const atribuicao = origin ? { estado: "pendente" as const, dados: encryptSecret(JSON.stringify(origin)), manifestacaoId: origin.manifestacaoId } : { estado: "ausente" as const, dados: null, manifestacaoId: null }
    const conteudoHash = fingerprint("conteudo", companyId, contentKey(form, campos))
    let doc: IMarketingSubmission
    try {
        doc = (
            await MarketingSubmission.create({
                companyId: site.companyId,
                siteId: site._id,
                formId: form._id,
                identificador: submissaoId,
                canal,
                conteudoHash,
                telefoneHash: "celular" in phone ? fingerprint("telefone", companyId, phone.celular) : null,
                estado: "processando",
                etapa: "recebida",
                dados: encryptSecret(JSON.stringify(campos)),
                atribuicao,
                filialId: form.filialId,
                proximaEm: new Date(now.getTime() + SUBMISSION_PROCESSING.esperaInicialMs),
                recebidaEm: now,
                dadosVencemEm: addDays(now, SUBMISSION_RETENTION.pendenteDias),
                expiraEm: addDays(now, SUBMISSION_RETENTION.identidadeDias),
            })
        ).toObject() as IMarketingSubmission
    } catch (error) {
        if (!isDuplicate(error)) throw error
        return repeated(input, conteudoHash, atribuicao, now)
    }
    observeFormReceived()
    await touch(site, form, now)
    await processSubmission(doc._id, doc.companyId, { now })
    return "recebida"
}

/** O outro canal pode trazer a origem que faltou; os dados comerciais do primeiro nunca mudam. */
async function repeated({ site, submissaoId }: ReceiveInput, conteudoHash: string, atribuicao: IMarketingSubmission["atribuicao"], now: Date): Promise<ReceiveResult> {
    const where = { companyId: site.companyId, siteId: site._id, identificador: submissaoId }
    const existing = (await MarketingSubmission.findOne(where).lean()) as IMarketingSubmission | null
    if (!existing) throw new Error("Envio repetido não encontrado")
    if (existing.conteudoHash !== conteudoHash) return "conflito"
    if (atribuicao.estado === "pendente") {
        const missing = { ...where, "atribuicao.estado": "ausente" }
        const reopened = await MarketingSubmission.updateOne({ ...missing, estado: "concluida" }, { $set: { atribuicao, estado: "processando", etapa: "origem", proximaEm: now } })
        if (reopened.modifiedCount === 0) await MarketingSubmission.updateOne({ ...missing, estado: { $in: ["processando", "pendente"] } }, { $set: { atribuicao } })
    }
    await processSubmission(existing._id, existing.companyId, { now })
    return "repetida"
}

/** Diagnóstico: o recebimento já está gravado, então uma falha aqui não muda a resposta. */
async function touch(site: IMarketingSite, form: IMarketingForm, now: Date): Promise<void> {
    try {
        await Promise.all([
            MarketingSite.updateOne({ _id: site._id, companyId: site.companyId }, { $set: { ultimaSubmissaoEm: now, ultimaComunicacaoEm: now, problema: null } }),
            MarketingForm.updateOne({ _id: form._id, companyId: site.companyId }, { $set: { ultimaSubmissaoEm: now } }),
        ])
    } catch (error) {
        loggerFor({ companyId: String(site.companyId), module: "marketing" }).warn({ err: error }, "[marketing] Diagnóstico do site não atualizado")
    }
}
