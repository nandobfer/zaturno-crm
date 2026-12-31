import type { ClientSession } from "mongoose"
import { encryptSecret } from "@/lib/crypto/secretBox"
import { observeFormReceived } from "@/lib/analytics/metrics"
import { inTransaction } from "@/lib/db/transaction"
import { loggerFor } from "@/lib/logger"
import { MarketingForm, type IMarketingForm } from "@/lib/db/models/MarketingForm"
import { MarketingSite, type IMarketingSite } from "@/lib/db/models/MarketingSite"
import { MarketingSubmission, type IMarketingSubmission } from "@/lib/db/models/MarketingSubmission"
import { getRetentionPolicy } from "../../services/policy-service"
import { addDays, type RetentionPolicy } from "../../utils/expiration"
import { SUBMISSION_PROCESSING, SUBMISSION_RETENTION, type SubmissionChannel } from "../constants"
import type { SubmissionFields } from "../schemas"
import { phoneOf } from "./contact-resolution"
import { fingerprint } from "./signing"
import { processSubmission } from "./submission-processor"
import { lockManifestation, permittedOrigin, type WebAttribution } from "./web-consent"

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

interface CollectableOrigin {
    origin: WebAttribution
    policy: RetentionPolicy
}

/** Falha ao avaliar a coleta descarta só a origem. */
async function collectable(companyId: string, atribuicao: WebAttribution | null): Promise<CollectableOrigin | null> {
    if (!atribuicao) return null
    try {
        const origin = await permittedOrigin(companyId, atribuicao)
        return origin && { origin, policy: await getRetentionPolicy() }
    } catch (error) {
        loggerFor({ companyId, module: "marketing" }).warn({ err: error }, "[marketing] Origem do envio não avaliada: descartada")
        return null
    }
}

const NO_ORIGIN = { estado: "ausente" as const, dados: null, manifestacaoId: null }

/** Origem a gravar no envio: autorização vencida ou já revogada nunca chega ao banco, nem na fila. */
async function originToStore(site: IMarketingSite, input: CollectableOrigin | null, now: Date, session?: ClientSession): Promise<IMarketingSubmission["atribuicao"]> {
    if (!input || !(await lockManifestation(site.companyId, input.origin, input.policy, now, session))) return NO_ORIGIN
    return { estado: "pendente", dados: encryptSecret(JSON.stringify(input.origin)), manifestacaoId: input.origin.manifestacaoId }
}

const isDuplicate = (error: unknown) => (error as { code?: number }).code === 11000

export async function receiveSubmission(input: ReceiveInput): Promise<ReceiveResult> {
    const { site, form, canal, submissaoId, campos } = input
    const now = input.now ?? new Date()
    const companyId = String(site.companyId)
    const phone = phoneOf(campos)
    const origin = await collectable(companyId, input.atribuicao)
    const conteudoHash = fingerprint("conteudo", companyId, contentKey(form, campos))
    const fields = {
        companyId: site.companyId,
        siteId: site._id,
        formId: form._id,
        identificador: submissaoId,
        canal,
        conteudoHash,
        telefoneHash: "celular" in phone ? fingerprint("telefone", companyId, phone.celular) : null,
        estado: "processando" as const,
        etapa: "recebida" as const,
        dados: encryptSecret(JSON.stringify(campos)),
        filialId: form.filialId,
        proximaEm: new Date(now.getTime() + SUBMISSION_PROCESSING.esperaInicialMs),
        recebidaEm: now,
        dadosVencemEm: addDays(now, SUBMISSION_RETENTION.pendenteDias),
        expiraEm: addDays(now, SUBMISSION_RETENTION.identidadeDias),
    }
    let doc: IMarketingSubmission
    try {
        doc = await inTransaction(async (session) => {
            const [created] = await MarketingSubmission.create([{ ...fields, atribuicao: await originToStore(site, origin, now, session) }], { session })
            return created!.toObject() as IMarketingSubmission
        })
    } catch (error) {
        if (!isDuplicate(error)) throw error
        return repeated(input, conteudoHash, origin, now)
    }
    observeFormReceived()
    await touch(site, form, now)
    await processSubmission(doc._id, doc.companyId, { now })
    return "recebida"
}

/** O outro canal pode trazer a origem que faltou; os dados comerciais do primeiro nunca mudam. */
async function repeated({ site, submissaoId }: ReceiveInput, conteudoHash: string, origin: CollectableOrigin | null, now: Date): Promise<ReceiveResult> {
    const where = { companyId: site.companyId, siteId: site._id, identificador: submissaoId }
    const existing = (await MarketingSubmission.findOne(where).lean()) as IMarketingSubmission | null
    if (!existing) throw new Error("Envio repetido não encontrado")
    if (existing.conteudoHash !== conteudoHash) return "conflito"
    if (origin && existing.atribuicao.estado === "ausente") {
        await inTransaction(async (session) => {
            const atribuicao = await originToStore(site, origin, now, session)
            if (atribuicao.estado !== "pendente") return
            const missing = { ...where, "atribuicao.estado": "ausente" }
            const reopened = await MarketingSubmission.updateOne({ ...missing, estado: "concluida" }, { $set: { atribuicao, estado: "processando", etapa: "origem", proximaEm: now } }, { session })
            if (reopened.modifiedCount === 0) await MarketingSubmission.updateOne({ ...missing, estado: { $in: ["processando", "pendente"] } }, { $set: { atribuicao } }, { session })
        })
    }
    await processSubmission(existing._id, existing.companyId, { now })
    return "repetida"
}

/** Diagnóstico: o recebimento já está gravado, então uma falha aqui não muda a resposta. A comunicação do script é outra data: aqui ela revelaria o envio a quem só alcança outra filial. */
async function touch(site: IMarketingSite, form: IMarketingForm, now: Date): Promise<void> {
    try {
        await Promise.all([
            MarketingSite.updateOne({ _id: site._id, companyId: site.companyId }, { $set: { ultimaSubmissaoEm: now } }),
            MarketingForm.updateOne({ _id: form._id, companyId: site.companyId }, { $set: { ultimaSubmissaoEm: now } }),
        ])
    } catch (error) {
        loggerFor({ companyId: String(site.companyId), module: "marketing" }).warn({ err: error }, "[marketing] Diagnóstico do site não atualizado")
    }
}
