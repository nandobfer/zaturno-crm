import { randomUUID } from "crypto"
import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Company } from "@/lib/db/models/Company"
import { Contact } from "@/lib/db/models/Contact"
import { Conversation } from "@/lib/db/models/Conversation"
import { MAX_SUMMARY_ATTEMPTS, MorningSummarySend } from "@/lib/db/models/MorningSummarySend"
import { User } from "@/lib/db/models/User"
import { UserPreference } from "@/lib/db/models/UserPreference"
import { buildCompanyContext, buildSubjectAuthContext, type CompanyContext, type CompanySummary } from "@/lib/auth/context"
import { loadViewAsTarget } from "@/lib/auth/view-as"
import { loggerFor } from "@/lib/logger"
import { listCompanyMembers } from "@/features/users/services/company-members"
import { normalizePhone } from "@/features/clients/utils/phone"
import { sendOutbound, type OutboundInstruction } from "@/features/whatsapp/outbound"
import type { VariableSource } from "@/features/whatsapp/template-mapping/utils/variables"
import type { SummarySkipReason } from "../constants"
import type { MorningSummarySettingsDto } from "../types"
import type { MorningSummarySourceType } from "../utils/morning-summary-catalog"
import { brasiliaClock, isSummaryDue } from "../utils/morning-summary-schedule"
import { isEmptySummary, morningSummaryTemplateParameters, morningSummaryText, morningSummaryValues, type MorningSummaryContent } from "../utils/morning-summary-text"
import { getMorningSummarySettings } from "./morning-summary-settings-service"
import { buildMyDayContent } from "./my-day-service"
import { sendingNumberProblem } from "@/features/whatsapp/numbers/sending-number"

/**
 * Rotina do resumo matinal (`resumo-matinal`, issue #90), a cada 5 minutos no agendador interno (Docker e
 * Vercel, o mesmo motor). Para cada empresa ativa com o resumo ligado, no dia e na janela do horário
 * (`isSummaryDue`), cada membro com o Meu dia recebe, pelo número de envio configurado (ZC-37), os compromissos de
 * hoje, as tarefas até hoje e "Quem atender hoje". Não recebe quem desligou no perfil, quem não tem celular
 * nem quem não tem nada para o dia. Janela de 24 h aberta com o celular → texto completo; fechada → o
 * template configurado (sem template, não envia). A reserva única por vendedor e dia evita envio em dobro.
 * Número de envio ausente, desativado ou removido: a empresa fica sem resumo e o motivo sai no relatório da rotina.
 */

const TIME_BUDGET_MS = 45_000
/** Reserva `processando` mais antiga que isto é de uma execução interrompida (o orçamento é de 45 s). */
const STALE_RESERVATION_MS = 10 * 60_000

function isRetryable(send: { status: string; retentavel?: boolean | null; tentativas?: number | null; reservadoEm?: Date | null }, now: Date): boolean {
    if ((send.tentativas ?? 1) >= MAX_SUMMARY_ATTEMPTS) return false
    if (send.status === "falhou") return send.retentavel === true
    return send.status === "processando" && Boolean(send.reservadoEm) && new Date(send.reservadoEm!).getTime() < now.getTime() - STALE_RESERVATION_MS
}
const SKIPPED_MEMBER = "skip"

/** URL pública do CRM (links do resumo); vazia sem `NEXT_PUBLIC_APP_URL`. */
const publicUrl = () => (process.env.NEXT_PUBLIC_APP_URL ?? "").trim().replace(/\/+$/, "")

function companySummary(company: { _id: Types.ObjectId; slug: string; nome: string; cores?: { primaria?: string | null; secundaria?: string | null } | null; logo?: { key?: string | null } | null }): CompanySummary {
    return {
        id: String(company._id),
        slug: company.slug,
        nome: company.nome,
        cores: { primaria: company.cores?.primaria ?? "#0B57C4", secundaria: company.cores?.secundaria ?? null },
        logoKey: company.logo?.key ?? null,
    }
}

/** Contexto da empresa do membro (mesmas regras de permissão e escopo das telas); `null` sem acesso. */
async function memberContext(memberId: string, company: CompanySummary): Promise<CompanyContext | null> {
    const target = await loadViewAsTarget(memberId)
    if (!target?.ativo) return null
    const auth = buildSubjectAuthContext({ id: target.id, nome: target.nome, roles: target.roles, links: target.extra ?? [] })
    return buildCompanyContext(auth, company)
}

/** A conversa da empresa com o celular do vendedor, NO NÚMERO de envio do resumo, está com a janela de 24 h aberta? */
export async function hasOpenWindow(companyId: Types.ObjectId, celular: string, now: Date, whatsappNumberId: Types.ObjectId): Promise<boolean> {
    const contacts = await Contact.find({ companyId, celular }).select("_id").lean()
    if (!contacts.length) return false
    return Boolean(await Conversation.exists({ companyId, contactId: { $in: contacts.map((contact) => contact._id) }, whatsappNumberId, janelaExpiraEm: { $gt: now } }))
}

export function summaryPayload(content: MorningSummaryContent, windowOpen: boolean, template: MorningSummarySettingsDto["template"], empresaNome: string): { formato: "texto" | "template"; payload: OutboundInstruction } | null {
    if (windowOpen) return { formato: "texto", payload: { type: "text", text: morningSummaryText(content) } as OutboundInstruction }
    if (!template) return null
    const params = morningSummaryTemplateParameters(template, template.variaveis as Record<string, VariableSource<MorningSummarySourceType>>, morningSummaryValues(content, empresaNome))
    return {
        formato: "template",
        payload: {
            type: "template",
            templateName: template.name,
            language: template.language,
            parameters: params.parameters,
            ...(Object.keys(params.headerParameters).length ? { headerParameters: params.headerParameters } : {}),
            ...(params.buttonParameters.length ? { buttonParameters: params.buttonParameters } : {}),
        } as OutboundInstruction,
    }
}

interface CompanyRun {
    company: CompanySummary
    settings: MorningSummarySettingsDto
    /** Número de envio do resumo (ativo, da empresa). */
    numberId: string
    now: Date
    day: string
    deadline: number
}

type MemberResult = "enviado" | "falhou" | SummarySkipReason | typeof SKIPPED_MEMBER

async function finishSend(companyId: Types.ObjectId, userId: Types.ObjectId, day: string, $set: Record<string, unknown>) {
    await MorningSummarySend.updateOne({ companyId, userId, dia: day }, { $set })
}

/** Tentativa que pode ser retomada: falha retentável ou reserva abandonada (execução interrompida). */
export function retryableSendFilter(now: Date): Record<string, unknown> {
    return {
        tentativas: { $lt: MAX_SUMMARY_ATTEMPTS },
        $or: [{ status: "falhou", retentavel: true }, { status: "processando", reservadoEm: { $lt: new Date(now.getTime() - STALE_RESERVATION_MS) } }],
    }
}

/**
 * Reserva o vendedor no dia: cria o registro ou, se já existe, retoma a tentativa retentável. O índice único e a
 * troca atômica barram a outra instância que chegar junto. `enviado` e `ignorado` nunca são retomados.
 */
async function reserve(companyId: Types.ObjectId, userId: Types.ObjectId, day: string, now: Date): Promise<boolean> {
    const key = { companyId, userId, dia: day }
    const existing = await MorningSummarySend.findOne(key).select("status retentavel tentativas reservadoEm").lean()
    if (!existing) {
        try {
            await MorningSummarySend.create({ ...key, status: "processando", reservadoEm: now })
            return true
        } catch {
            return false
        }
    }
    const claimed = await MorningSummarySend.updateOne({ ...key, ...retryableSendFilter(now) }, { $set: { status: "processando", reservadoEm: now, retentavel: false }, $inc: { tentativas: 1 } })
    return claimed.modifiedCount === 1
}

async function runMember(run: CompanyRun, memberId: string): Promise<MemberResult> {
    const companyId = new Types.ObjectId(run.company.id)
    const userId = new Types.ObjectId(memberId)
    const existing = await MorningSummarySend.findOne({ companyId, userId, dia: run.day }).select("status retentavel tentativas reservadoEm").lean()
    if (existing && !isRetryable(existing, run.now)) return SKIPPED_MEMBER
    const ctx = await memberContext(memberId, run.company)
    if (!ctx || !ctx.can("my_day.view")) return SKIPPED_MEMBER
    if (!(await reserve(companyId, userId, run.day, run.now))) return SKIPPED_MEMBER
    const skip = async (motivo: SummarySkipReason) => {
        await finishSend(companyId, userId, run.day, { status: "ignorado", motivo })
        return motivo
    }

    const [user, preference] = await Promise.all([
        User.findById(userId).select("nome telefone").lean(),
        UserPreference.findOne({ companyId, userId }).select("resumoMatinal").lean(),
    ])
    if (preference?.resumoMatinal?.receber === false) return skip("preferencia_desligada")
    const phone = normalizePhone(user?.telefone)
    if (!phone.whatsappValido || !phone.e164) return skip("sem_celular")

    const link = publicUrl() ? `${publicUrl()}/${run.company.slug}/meu-dia` : ""
    const content = await buildMyDayContent(ctx, { vendedorNome: user?.nome ?? "", link }, run.now)
    if (isEmptySummary(content)) return skip("nada_para_hoje")

    const message = summaryPayload(content, await hasOpenWindow(companyId, phone.e164, run.now, new Types.ObjectId(run.numberId)), run.settings.template, run.company.nome)
    if (!message) return skip("sem_template")

    const result = await sendOutbound({
        to: phone.e164,
        payload: message.payload,
        idempotencyKey: `resumo-matinal:${run.company.id}:${memberId}:${run.day}`,
        messageId: randomUUID(),
        companyId: run.company.id,
        whatsappNumberId: run.numberId,
        origem: "automatico",
    })
    if (result.status === "sent") {
        await finishSend(companyId, userId, run.day, { status: "enviado", formato: message.formato, enviadoEm: new Date() })
        return "enviado"
    }
    // Falha retentável (canal indisponível, resposta vazia…) é retomada nas próximas execuções da janela.
    await finishSend(companyId, userId, run.day, { status: "falhou", retentavel: result.retryable, formato: message.formato, erro: `${result.errorCode}: ${result.errorMessage}`.slice(0, 500) })
    loggerFor({ companyId: run.company.id, userId: memberId }).warn({ errorCode: result.errorCode, retryable: result.retryable }, "[meu-dia] Resumo matinal não enviado")
    return "falhou"
}

export async function runMorningSummaries(now: Date = new Date()): Promise<string> {
    await dbConnect()
    const deadline = Date.now() + TIME_BUDGET_MS
    const day = brasiliaClock(now).day
    const companies = await Company.find({ ativa: true }).select("_id slug nome cores logo").lean()
    const totals = { enviados: 0, falhas: 0, ignorados: 0 }
    const avisos: string[] = []
    for (const company of companies) {
        if (Date.now() >= deadline) break
        const companyId = String(company._id)
        try {
            const settings = await getMorningSummarySettings(companyId)
            if (!isSummaryDue(settings, now)) continue
            const number = await sendingNumberProblem(companyId, settings.whatsappNumberId)
            if (!number.ok) {
                avisos.push(`${company.nome}: ${number.problema}`)
                loggerFor({ companyId }).warn({ problema: number.problema }, "[meu-dia] Resumo matinal sem número de envio")
                continue
            }
            const run: CompanyRun = { company: companySummary(company as Parameters<typeof companySummary>[0]), settings, numberId: number.numberId, now, day, deadline }
            for (const member of await listCompanyMembers(companyId)) {
                if (Date.now() >= deadline) break
                try {
                    const result = await runMember(run, member.id)
                    if (result === "enviado") totals.enviados += 1
                    else if (result === "falhou") totals.falhas += 1
                    else if (result !== SKIPPED_MEMBER) totals.ignorados += 1
                } catch (error) {
                    // Só a tentativa em andamento vira falha retentável; um resultado já gravado não muda.
                    await MorningSummarySend.updateOne(
                        { companyId: company._id, userId: new Types.ObjectId(member.id), dia: day, status: "processando" },
                        { $set: { status: "falhou", retentavel: true, erro: error instanceof Error ? error.message.slice(0, 500) : "Erro" } },
                    ).catch(() => undefined)
                    totals.falhas += 1
                    loggerFor({ companyId, userId: member.id }).error({ err: error }, "[meu-dia] Falha no resumo matinal")
                }
            }
        } catch (error) {
            loggerFor({ companyId }).error({ err: error }, "[meu-dia] Falha no resumo matinal da empresa")
        }
    }
    const resumo = `Resumos enviados: ${totals.enviados}; não enviados: ${totals.ignorados}; falhas: ${totals.falhas}`
    return avisos.length ? `${resumo}. Sem envio: ${avisos.join("; ")}` : resumo
}
