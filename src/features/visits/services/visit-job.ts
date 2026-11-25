import { randomUUID } from "crypto"
import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Client } from "@/lib/db/models/Client"
import { Company } from "@/lib/db/models/Company"
import { PortfolioSettings } from "@/lib/db/models/PortfolioSettings"
import { User } from "@/lib/db/models/User"
import { Visit, type IVisit } from "@/lib/db/models/Visit"
import { recordAudit } from "@/lib/audit/record"
import { logger, loggerFor } from "@/lib/logger"
import { publishToChannels, userChannel } from "@/lib/pusher/channels"
import { normalizePhone } from "@/features/clients/utils/phone"
import { hasOpenWindow } from "@/features/my-day/services/morning-summary-job"
import { brasiliaDay, brasiliaDayStart } from "@/features/offers/constants"
import { sendOutbound, type OutboundInstruction } from "@/features/whatsapp/outbound"
import { VISIT_REMINDER_EVENT, VISIT_REMINDER_HOURS, VISIT_REMINDER_TEXT } from "../constants"
import type { VisitReminderTemplateDto } from "../types"
import { visitReminderTemplateParameters, type VisitReminderValues } from "../utils/visit-reminder"
import { publishVisitChanged } from "./events"
import { visitSettingsFrom } from "./visit-settings-service"
import { sendingNumberProblem } from "@/features/whatsapp/numbers/sending-number"

/**
 * Rotina `visitas` (issue #51), a cada 5 minutos no agendador interno (mesmo motor no Docker e na Vercel):
 * 1. lembrete da visita aberta há 4 horas (uma vez por visita: `lembreteEm` marcado antes do envio) — no
 *    WhatsApp do vendedor (texto com a janela de 24 h aberta; senão o template configurado) e sempre o aviso
 *    no CRM (canal pessoal);
 * 2. fechamento à meia-noite (Brasília): em andamento de dias anteriores → "Sem check-out" (sem resultado, fora
 *    da cobertura); planejada de dias anteriores → "Não realizada". Vale também com Visitas desligado, para
 *    nada ficar aberto.
 * Gravações condicionais (repetir é seguro); orçamento de 45 s por execução.
 */

const TIME_BUDGET_MS = 45_000
const BATCH = 200
const AUDIT_USER = "system"

const publicUrl = () => (process.env.NEXT_PUBLIC_APP_URL ?? "").trim().replace(/\/+$/, "")

const hourLabel = (date: Date) => new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }).format(date)

export function reminderPayload(values: VisitReminderValues, windowOpen: boolean, template: VisitReminderTemplateDto | null): OutboundInstruction | null {
    if (windowOpen) return { type: "text", text: VISIT_REMINDER_TEXT(values.visita.cliente) } as OutboundInstruction
    if (!template) return null
    const params = visitReminderTemplateParameters(template, template.variaveis, values)
    return {
        type: "template",
        templateName: template.name,
        language: template.language,
        parameters: params.parameters,
        ...(Object.keys(params.headerParameters).length ? { headerParameters: params.headerParameters } : {}),
        ...(params.buttonParameters.length ? { buttonParameters: params.buttonParameters } : {}),
    } as OutboundInstruction
}

type ReminderResult = "whatsapp" | "so_crm" | "falhou"

async function remind(company: { _id: Types.ObjectId; slug: string; nome: string }, visit: IVisit, template: VisitReminderTemplateDto | null, numberId: string | null, now: Date): Promise<ReminderResult> {
    const companyId = String(company._id)
    const log = loggerFor({ companyId, userId: String(visit.vendedorId) })
    const [user, client] = await Promise.all([User.findById(visit.vendedorId).select("nome telefone").lean(), Client.findOne({ _id: visit.clientId, companyId: company._id }).select("razaoSocial").lean()])
    const cliente = (client?.razaoSocial as string | undefined) ?? "cliente"
    // Aviso no CRM: sempre (toast pessoal; a tela busca a visita aberta).
    await publishToChannels([userChannel(String(visit.vendedorId))], VISIT_REMINDER_EVENT, { companyId, visitId: String(visit._id), clientNome: cliente }, companyId)
    const phone = normalizePhone(user?.telefone)
    // Sem número de envio utilizável (o motivo já saiu no relatório): só o aviso no CRM.
    if (!numberId || !phone.whatsappValido || !phone.e164) return "so_crm"
    const values: VisitReminderValues = {
        vendedor: { nome: user?.nome ?? "" },
        visita: { cliente, checkin: visit.checkin ? hourLabel(new Date(visit.checkin.em)) : "", link: publicUrl() ? `${publicUrl()}/${company.slug}/meu-dia` : "" },
        empresa: { nome: company.nome },
    }
    const payload = reminderPayload(values, await hasOpenWindow(company._id, phone.e164, now, new Types.ObjectId(numberId)), template)
    if (!payload) return "so_crm"
    try {
        const result = await sendOutbound({ to: phone.e164, payload, idempotencyKey: `visita-lembrete:${String(visit._id)}`, messageId: randomUUID(), companyId, whatsappNumberId: numberId, origem: "automatico" })
        if (result.status === "sent") return "whatsapp"
        log.warn({ visitId: String(visit._id), errorCode: result.errorCode }, "[visitas] Lembrete não enviado")
    } catch (error) {
        log.warn({ err: error, visitId: String(visit._id) }, "[visitas] Falha ao enviar o lembrete")
    }
    return "falhou"
}

async function runReminders(now: Date, deadline: number, totals: Record<string, number>, avisos: string[]) {
    const enabled = await PortfolioSettings.find({ "visitas.ativo": true }).select("companyId visitas").lean()
    if (!enabled.length) return
    const companies = await Company.find({ _id: { $in: enabled.map((item) => item.companyId) }, ativa: true }).select("_id slug nome").lean()
    const settingsOf = new Map(enabled.map((item) => [String(item.companyId), visitSettingsFrom(item.visitas)]))
    const limit = new Date(now.getTime() - VISIT_REMINDER_HOURS * 60 * 60 * 1000)
    for (const company of companies) {
        if (Date.now() >= deadline) return
        const settings = settingsOf.get(String(company._id))
        const template = settings?.lembreteTemplate ?? null
        const due = (await Visit.find({ companyId: company._id, status: "em_andamento", lembreteEm: null, "checkin.em": { $lte: limit } }).limit(BATCH).lean()) as IVisit[]
        if (!due.length) continue
        const number = await sendingNumberProblem(String(company._id), settings?.whatsappNumberId)
        if (!number.ok) {
            avisos.push(`${company.nome}: ${number.problema}`)
            loggerFor({ companyId: String(company._id) }).warn({ problema: number.problema }, "[visitas] Lembrete sem número de envio: só o aviso no CRM")
        }
        const numberId = number.ok ? number.numberId : null
        for (const visit of due) {
            if (Date.now() >= deadline) return
            // Marca antes de enviar: outra instância que chegar junto não manda em dobro.
            const claimed = await Visit.updateOne({ _id: visit._id, status: "em_andamento", lembreteEm: null }, { $set: { lembreteEm: now } })
            if (!claimed.modifiedCount) continue
            try {
                const result = await remind(company as { _id: Types.ObjectId; slug: string; nome: string }, visit, template, numberId, now)
                totals[result] = (totals[result] ?? 0) + 1
            } catch (error) {
                totals.falhou = (totals.falhou ?? 0) + 1
                loggerFor({ companyId: String(company._id) }).error({ err: error, visitId: String(visit._id) }, "[visitas] Falha no lembrete")
            }
        }
    }
}

async function closeBatch(companyId: Types.ObjectId, filter: Record<string, unknown>, status: "sem_checkout" | "nao_realizada", now: Date, deadline: number): Promise<number> {
    let closed = 0
    while (Date.now() < deadline) {
        const rows = (await Visit.find({ companyId, ...filter }).limit(BATCH).lean()) as IVisit[]
        if (!rows.length) break
        for (const visit of rows) {
            const result = await Visit.updateOne({ _id: visit._id, status: visit.status }, { $set: { status, ...(status === "sem_checkout" ? { fechadaAutomaticamenteEm: now } : {}) } })
            if (!result.modifiedCount) continue
            closed += 1
            const companyId = String(visit.companyId)
            await recordAudit({ companyId, userId: AUDIT_USER, entidade: "Visita", entidadeId: String(visit._id), acao: "ENCERRAR", antes: { status: visit.status }, depois: { status } })
            await publishVisitChanged(companyId, visit)
        }
        if (rows.length < BATCH) break
    }
    return closed
}

export async function runVisitRoutine(now: Date = new Date()): Promise<string> {
    await dbConnect()
    const deadline = Date.now() + TIME_BUDGET_MS
    const totals: Record<string, number> = {}
    const avisos: string[] = []
    try {
        await runReminders(now, deadline, totals, avisos)
    } catch (error) {
        logger.error({ err: error }, "[visitas] Falha nos lembretes")
    }
    const todayStart = brasiliaDayStart(brasiliaDay(now))
    const today = brasiliaDay(now)
    // Fechamento por empresa, filtrado pelo `companyId` (convenção de índices: `companyId` como prefixo).
    const companies = (await Company.find({}).select("_id").lean()) as Array<{ _id: Types.ObjectId }>
    let semCheckout = 0
    let naoRealizadas = 0
    for (const company of companies) {
        if (Date.now() >= deadline) break
        semCheckout += await closeBatch(company._id, { status: "em_andamento", "checkin.em": { $lt: todayStart } }, "sem_checkout", now, deadline)
        naoRealizadas += await closeBatch(company._id, { status: "planejada", data: { $lt: today } }, "nao_realizada", now, deadline)
    }
    const resumo = `Lembretes no WhatsApp: ${totals.whatsapp ?? 0}; só no CRM: ${totals.so_crm ?? 0}; falhas: ${totals.falhou ?? 0}; sem check-out: ${semCheckout}; não realizadas: ${naoRealizadas}`
    return avisos.length ? `${resumo}. Sem número de envio: ${avisos.join("; ")}` : resumo
}

