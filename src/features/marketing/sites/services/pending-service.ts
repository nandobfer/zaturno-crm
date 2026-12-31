import { Types } from "mongoose"
import { Client } from "@/lib/db/models/Client"
import { Contact, type IContact } from "@/lib/db/models/Contact"
import { MarketingForm } from "@/lib/db/models/MarketingForm"
import { MarketingSite } from "@/lib/db/models/MarketingSite"
import { MarketingSubmission, type IMarketingSubmission } from "@/lib/db/models/MarketingSubmission"
import { DomainError, fieldDomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { dbConnect } from "@/lib/db"
import { decryptSecret, encryptSecret } from "@/lib/crypto/secretBox"
import { recordAudit } from "@/lib/audit/record"
import { clientScopeFilter } from "@/features/clients/services/client-access"
import { assertCanConfigureMarketing, assertCanReadSettings, assertMarketing, findMarketingContact } from "../../services/access"
import { PENDING_LABELS, SUBMISSION_PROCESSING } from "../constants"
import type { PendingQuery, PendingResolveInput, SubmissionFields } from "../schemas"
import type { PendingSubmissionDetailDto, PendingSubmissionDto } from "../types"
import { phoneOf } from "./contact-resolution"
import { assertAll, findPending, siteScopeFilter } from "./site-access"
import { publishSubmissionChange } from "./site-events"
import { fingerprint } from "./signing"
import { processSubmission } from "./submission-processor"

/**
 * Recebimentos com pendência (ZC-94). A lista só tem categorias; abrir um deles mostra os campos enviados e exige também
 * o alcance comercial (clientes e funil).
 */
async function toDtos(companyId: string, rows: readonly IMarketingSubmission[]): Promise<PendingSubmissionDto[]> {
    const names = async (model: typeof MarketingSite | typeof MarketingForm, ids: Types.ObjectId[]) => {
        const docs = (await (model as typeof MarketingSite).find({ _id: { $in: ids }, companyId }).select("nome").lean()) as Array<{ _id: Types.ObjectId; nome: string }>
        return new Map(docs.map((doc) => [String(doc._id), doc.nome]))
    }
    const [sites, forms] = await Promise.all([names(MarketingSite, rows.map((row) => row.siteId)), names(MarketingForm, rows.map((row) => row.formId))])
    return rows.map((row) => {
        const categoria = row.pendencia ?? "falha_processamento"
        return {
            id: String(row._id),
            siteNome: sites.get(String(row.siteId)) ?? "Site removido",
            formularioNome: forms.get(String(row.formId)) ?? "Formulário removido",
            categoria,
            ...PENDING_LABELS[categoria],
            recebidaEm: row.recebidaEm.toISOString(),
            venceEm: row.dadosVencemEm.toISOString(),
        }
    })
}

export async function listPending(ctx: CompanyContext, { siteId, formId, page, limit }: PendingQuery, now = new Date()): Promise<{ items: PendingSubmissionDto[]; page: number; limit: number; total: number }> {
    assertCanReadSettings(ctx)
    await dbConnect()
    const where = { ...(await siteScopeFilter(ctx)), estado: "pendente", dadosVencemEm: { $gt: now }, ...(siteId ? { siteId: new Types.ObjectId(siteId) } : {}), ...(formId ? { formId: new Types.ObjectId(formId) } : {}) }
    const [rows, total] = await Promise.all([
        MarketingSubmission.find(where as never).sort({ recebidaEm: -1 }).skip((page - 1) * limit).limit(limit).select("-dados -atribuicao").lean() as Promise<IMarketingSubmission[]>,
        MarketingSubmission.countDocuments(where as never),
    ])
    return { items: await toDtos(ctx.companyId, rows), page, limit, total }
}

const readFields = (submission: IMarketingSubmission): SubmissionFields => (submission.dados ? (JSON.parse(decryptSecret(submission.dados)) as SubmissionFields) : {})

/** Contatos com o mesmo número que a pessoa alcança. */
async function reachableCandidates(ctx: CompanyContext, fields: SubmissionFields): Promise<PendingSubmissionDetailDto["candidatos"]> {
    const phone = phoneOf(fields)
    if (!("celular" in phone)) return []
    const contacts = (await Contact.find({ companyId: ctx.companyId, celular: phone.celular }).limit(20).lean()) as IContact[]
    const candidates: PendingSubmissionDetailDto["candidatos"] = []
    for (const contact of contacts) {
        const reachable = await findMarketingContact(ctx, String(contact._id)).catch((error: unknown) => {
            if (error instanceof DomainError && error.status === 404) return null
            throw error
        })
        if (!reachable) continue
        const client = contact.clientId ? ((await Client.findOne({ $and: [await clientScopeFilter(ctx), { _id: contact.clientId }] }).select("razaoSocial nomeFantasia").lean()) as { razaoSocial?: string; nomeFantasia?: string | null } | null) : null
        candidates.push({ id: String(contact._id), nome: contact.nome?.trim() || "Contato sem nome", clienteNome: client ? client.nomeFantasia || client.razaoSocial || null : null })
    }
    return candidates
}

export async function getPending(ctx: CompanyContext, submissionId: string): Promise<PendingSubmissionDetailDto> {
    assertMarketing(ctx, "marketing.configure")
    assertAll(ctx, "clients.view", "funnel.view")
    const submission = await findPending(ctx, submissionId)
    const [dto] = await toDtos(ctx.companyId, [submission])
    const campos = readFields(submission)
    return { ...dto!, campos, candidatos: await reachableCandidates(ctx, campos) }
}

export interface PendingOutcomeDto {
    situacao: "resolvida" | "pendente" | "descartada"
    mensagem: string
}

async function outcomeOf(submission: IMarketingSubmission): Promise<PendingOutcomeDto> {
    const current = (await MarketingSubmission.findOne({ _id: submission._id, companyId: submission.companyId }).select("estado pendencia").lean()) as Pick<IMarketingSubmission, "estado" | "pendencia"> | null
    if (current?.estado === "pendente" && current.pendencia) return { situacao: "pendente", mensagem: `${PENDING_LABELS[current.pendencia].titulo}. ${PENDING_LABELS[current.pendencia].acao}` }
    if (current?.estado === "processando") return { situacao: "pendente", mensagem: "O processamento continua em segundo plano." }
    return { situacao: "resolvida", mensagem: "Recebimento processado." }
}

async function reprocess(ctx: CompanyContext, submission: IMarketingSubmission, changes: Record<string, unknown>, detail: Record<string, unknown>): Promise<PendingOutcomeDto> {
    const now = new Date()
    const saved = await MarketingSubmission.updateOne(
        { _id: submission._id, companyId: submission.companyId, estado: "pendente" },
        { $set: { ...changes, estado: "processando", pendencia: null, tentativas: 0, proximaEm: new Date(now.getTime() + SUBMISSION_PROCESSING.esperaInicialMs) } },
    )
    if (saved.modifiedCount === 0) throw new DomainError(409, "Este recebimento já foi tratado por outra pessoa.", "SUBMISSION_ALREADY_HANDLED")
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: "MarketingRecebimento", entidadeId: String(submission._id), acao: "EXECUTAR", antes: { pendencia: submission.pendencia }, depois: detail })
    await processSubmission(submission._id, submission.companyId)
    return outcomeOf(submission)
}

/** Depois de corrigir a filial, a coluna ou o cadastro. */
export async function reprocessPending(ctx: CompanyContext, submissionId: string): Promise<PendingOutcomeDto> {
    await assertCanConfigureMarketing(ctx)
    assertAll(ctx, "funnel.create")
    return reprocess(ctx, await findPending(ctx, submissionId), {}, { acao: "reprocessar" })
}

export async function resolvePending(ctx: CompanyContext, submissionId: string, input: PendingResolveInput): Promise<PendingOutcomeDto> {
    await assertCanConfigureMarketing(ctx)
    assertAll(ctx, "clients.view", "clients.edit", "funnel.view", "funnel.create")
    const submission = await findPending(ctx, submissionId)
    if (input.acao === "descartar") {
        const saved = await MarketingSubmission.updateOne(
            { _id: submission._id, companyId: submission.companyId, estado: "pendente" },
            { $set: { estado: "descartada", pendencia: null, dados: null, "atribuicao.estado": "descartada", "atribuicao.dados": null, concluidaEm: new Date() } },
        )
        if (saved.modifiedCount === 0) throw new DomainError(409, "Este recebimento já foi tratado por outra pessoa.", "SUBMISSION_ALREADY_HANDLED")
        await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: "MarketingRecebimento", entidadeId: submissionId, acao: "EXCLUIR", antes: { pendencia: submission.pendencia } })
        await publishSubmissionChange(submission)
        return { situacao: "descartada", mensagem: "Recebimento descartado." }
    }
    if (input.acao === "corrigir_celular") {
        const phone = phoneOf({ celular: input.celular })
        if (!("celular" in phone)) throw fieldDomainError(422, "Informe um celular válido, com DDD", "INVALID_PHONE", "celular")
        const dados = encryptSecret(JSON.stringify({ ...readFields(submission), celular: phone.celular.startsWith("55") ? phone.celular : `+${phone.celular}` }))
        return reprocess(ctx, submission, { dados, telefoneHash: fingerprint("telefone", ctx.companyId, phone.celular), contatoEscolhidoId: null }, { acao: input.acao })
    }
    const contact = await findMarketingContact(ctx, input.contactId)
    // Só entre os contatos do número enviado: a escolha não liga o envio a outra pessoa.
    if (!submission.telefoneHash || !contact.celular || fingerprint("telefone", ctx.companyId, contact.celular) !== submission.telefoneHash) {
        throw fieldDomainError(422, "Escolha um contato com o mesmo número do envio", "CONTACT_MISMATCH", "contactId")
    }
    return reprocess(ctx, submission, { contatoEscolhidoId: contact._id }, { acao: input.acao, contactId: input.contactId })
}
