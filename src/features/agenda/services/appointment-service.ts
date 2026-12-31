import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Appointment, type IAppointment, type IAppointmentFact, type IAppointmentHistoryEntry } from "@/lib/db/models/Appointment"
import { Client } from "@/lib/db/models/Client"
import { Visit } from "@/lib/db/models/Visit"
import { recordAudit } from "@/lib/audit/record"
import { DomainError, fieldDomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { createAuditContext } from "@/lib/db/plugins/audit.plugin"
import { loggerFor } from "@/lib/logger"
import { publishCompanyEvent, userChannel } from "@/lib/pusher/channels"
import { findScopedClient } from "@/features/clients/services/client-access"
import { newMarker } from "@/features/marketing/conversions/marker"
import { syncPlannedVisit } from "@/features/visits/services/visit-agenda-sync"
import { APPOINTMENTS_EVENT } from "../constants"
import type { AppointmentCancelData, AppointmentData, AppointmentQuery, AppointmentRescheduleData, AppointmentUpdateData } from "../schemas"
import { END_BEFORE_START_MESSAGE } from "../schemas"
import type { AppointmentDto, AppointmentListResponse, AppointmentTypeDto, AppointmentVisitDto } from "../types"
import { brasiliaInstant, minutesOf } from "../utils/brasilia-time"
import { actorName, agendaItemFilter, agendaVisibilityFilter, assertLeadOfClient, canSeeTeamAgenda, resolveResponsible, responsibleNames } from "./agenda-access"
import { appointmentTypeMap, assertUsableType } from "./appointment-type-service"

/**
 * Compromissos da Agenda (issue #89): mesmas regras de quem cria e repassa das tarefas. Arrastar na
 * Agenda reagenda (`reschedule`); o fim tem de ser depois do início (erro no campo Fim). Sem
 * sincronização com Google ou Outlook.
 */

type Filter = Record<string, unknown>

const notFound = () => new DomainError(404, "Compromisso não encontrado")
const cancelled = () => new DomainError(409, "O compromisso foi cancelado.", "APPOINTMENT_CANCELLED")
const UNKNOWN_TYPE: Pick<AppointmentTypeDto, "nome" | "cor"> = { nome: "Compromisso", cor: "cinza" }

/** "23/10 14:00" (para o histórico). */
const slotLabel = (data: string, inicio: string) => `${data.slice(8, 10)}/${data.slice(5, 7)} ${inicio}`

function assertEndAfterStart(inicio: string, fim: string) {
    if (minutesOf(fim) <= minutesOf(inicio)) throw fieldDomainError(422, END_BEFORE_START_MESSAGE, "APPOINTMENT_END_BEFORE_START", "fim")
}

interface Lookups {
    clients: Map<string, string>
    users: Map<string, string>
    types: Map<string, AppointmentTypeDto>
    visits: Map<string, AppointmentVisitDto>
}

function toDto(item: IAppointment, lookups: Lookups): AppointmentDto {
    const type = lookups.types.get(item.tipo) ?? UNKNOWN_TYPE
    return {
        id: String(item._id),
        tipo: item.tipo,
        tipoNome: type.nome,
        cor: type.cor,
        clientId: String(item.clientId),
        clientNome: lookups.clients.get(String(item.clientId)) ?? "Cliente sem acesso",
        leadId: item.leadId ? String(item.leadId) : null,
        data: item.data,
        inicio: item.inicio,
        fim: item.fim,
        inicioEm: new Date(item.inicioEm).toISOString(),
        fimEm: new Date(item.fimEm).toISOString(),
        observacoes: item.observacoes ?? "",
        responsavelId: String(item.responsavelId),
        responsavelNome: lookups.users.get(String(item.responsavelId)) ?? null,
        status: item.status,
        motivoCancelamento: item.motivoCancelamento ?? null,
        visita: item.tipo === "visita" ? (lookups.visits.get(String(item._id)) ?? null) : null,
        historico: (item.historico ?? []).map((entry) => ({
            tipo: entry.tipo,
            em: new Date(entry.em).toISOString(),
            porNome: entry.porNome,
            deNome: entry.deNome ?? null,
            paraNome: entry.paraNome ?? null,
            antes: entry.antes ?? null,
            depois: entry.depois ?? null,
            motivo: entry.motivo ?? null,
        })),
    }
}

/** Visita ligada a cada compromisso Visita (issue #51), numa consulta só; havendo mais de uma, a mais recente. */
async function linkedVisits(companyId: string, items: readonly IAppointment[]): Promise<Map<string, AppointmentVisitDto>> {
    const ids = items.filter((item) => item.tipo === "visita").map((item) => item._id)
    const map = new Map<string, AppointmentVisitDto>()
    if (!ids.length) return map
    const rows = (await Visit.find({ companyId: new Types.ObjectId(companyId), appointmentId: { $in: ids }, status: { $ne: "cancelada" } })
        .select("appointmentId status createdAt")
        .sort({ createdAt: 1 })
        .lean()) as Array<{ _id: Types.ObjectId; appointmentId: Types.ObjectId; status: AppointmentVisitDto["status"] }>
    for (const row of rows) map.set(String(row.appointmentId), { id: String(row._id), status: row.status })
    return map
}

async function toDtos(ctx: CompanyContext, items: readonly IAppointment[]): Promise<AppointmentDto[]> {
    const clientIds = [...new Set(items.map((item) => String(item.clientId)))]
    const [clients, users, types, visits] = await Promise.all([
        clientIds.length ? Client.find({ companyId: ctx.companyId, _id: { $in: clientIds.map((id) => new Types.ObjectId(id)) } }).select("razaoSocial").lean() : Promise.resolve([]),
        responsibleNames(ctx.companyId),
        appointmentTypeMap(ctx.companyId),
        linkedVisits(ctx.companyId, items),
    ])
    const lookups = { clients: new Map(clients.map((client) => [String(client._id), client.razaoSocial as string])), users, types, visits }
    return items.map((item) => toDto(item, lookups))
}

export async function listAppointments(ctx: CompanyContext, query: AppointmentQuery, now: Date = new Date()): Promise<AppointmentListResponse> {
    await dbConnect()
    const podeVerEquipe = await canSeeTeamAgenda(ctx)
    const and: Filter[] = [await agendaVisibilityFilter(ctx, query.visao, query.visao === "equipe" ? (query.vendedor ?? []) : []), { status: "agendado" }]
    if (query.de) and.push({ data: { $gte: query.de } })
    if (query.ate) and.push({ data: { $lte: query.ate } })
    if (query.proximos) and.push({ fimEm: { $gte: now } })
    if (query.clientId) and.push({ clientId: new Types.ObjectId(query.clientId) })
    const rows = (await Appointment.find({ $and: and }).sort({ inicioEm: 1, _id: 1 }).limit(query.limit).lean()) as IAppointment[]
    return { items: await toDtos(ctx, rows), visao: query.visao, podeVerEquipe }
}

async function findAppointment(ctx: CompanyContext, id: string): Promise<IAppointment> {
    if (!Types.ObjectId.isValid(id)) throw notFound()
    const item = (await Appointment.findOne({ $and: [await agendaItemFilter(ctx), { _id: new Types.ObjectId(id) }] }).lean()) as IAppointment | null
    if (!item) throw notFound()
    return item
}

function historyEntry(ctx: CompanyContext, tipo: IAppointmentHistoryEntry["tipo"], now: Date, extra: Partial<IAppointmentHistoryEntry> = {}): IAppointmentHistoryEntry {
    return { tipo, em: now, porId: new Types.ObjectId(ctx.auth.userId), porNome: actorName(ctx), ...extra }
}

async function notify(ctx: CompanyContext, item: Pick<IAppointment, "_id" | "clientId" | "filialId" | "responsavelId">, extraUsers: string[] = []) {
    const users = [...new Set([String(item.responsavelId), ...extraUsers])]
    await publishCompanyEvent({
        companyId: ctx.companyId,
        filialId: item.filialId ? String(item.filialId) : null,
        event: APPOINTMENTS_EVENT,
        payload: { appointmentId: String(item._id), clientId: String(item.clientId) },
        extraChannels: users.map(userChannel),
    })
}

function audit(ctx: CompanyContext, id: string, acao: "CRIAR" | "ATUALIZAR" | "ATRIBUIR" | "CANCELAR", antes: Record<string, unknown> | undefined, depois: Record<string, unknown>) {
    return recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: "Compromisso", entidadeId: id, acao, antes, depois })
}

const log = (ctx: CompanyContext) => loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId })

const timeSet = (data: string, inicio: string, fim: string) => ({ data, inicio, fim, inicioEm: brasiliaInstant(data, inicio), fimEm: brasiliaInstant(data, fim) })

export async function createAppointment(ctx: CompanyContext, input: AppointmentData, now: Date = new Date()): Promise<AppointmentDto> {
    await dbConnect()
    assertEndAfterStart(input.inicio, input.fim)
    await assertUsableType(ctx.companyId, input.tipo)
    const client = await findScopedClient(ctx, input.clientId)
    const responsavel = await resolveResponsible(ctx, input.responsavelId, client)
    const leadId = await assertLeadOfClient(ctx, input.leadId, input.clientId)
    const historico = [historyEntry(ctx, "criado", now)]
    if (responsavel.id !== ctx.auth.userId) historico.push(historyEntry(ctx, "repassado", now, { deNome: actorName(ctx), paraNome: responsavel.nome }))
    const item = new Appointment({
        companyId: ctx.companyId,
        filialId: client.filialId ?? null,
        clientId: client._id,
        leadId,
        tipo: input.tipo,
        ...timeSet(input.data, input.inicio, input.fim),
        observacoes: input.observacoes ?? "",
        responsavelId: new Types.ObjectId(responsavel.id),
        status: "agendado",
        criadoPorId: new Types.ObjectId(ctx.auth.userId),
        historico,
        ...(leadId ? { marketing: { ...newMarker(now), validoEm: now, fatos: [factOf("agendado", now, { tipo: input.tipo, leadId, inicioEm: brasiliaInstant(input.data, input.inicio) })] } } : {}),
    })
    item.set("_auditContext", createAuditContext(ctx.auth.authId))
    await item.save()
    const saved = item.toObject() as IAppointment
    await audit(ctx, String(saved._id), "CRIAR", undefined, { tipo: saved.tipo, clientId: String(saved.clientId), data: saved.data, inicio: saved.inicio, fim: saved.fim, responsavelId: responsavel.id })
    log(ctx).info({ appointmentId: String(saved._id), clientId: String(saved.clientId) }, "[agenda] Compromisso criado")
    await syncPlannedVisit(ctx.companyId, saved)
    await notify(ctx, saved)
    return (await toDtos(ctx, [saved]))[0]!
}

/** Retrato do compromisso para as conversões do Marketing (ZC-95). */
const factOf = (acao: IAppointmentFact["acao"], em: Date, item: Pick<IAppointment, "tipo" | "leadId" | "inicioEm">) => ({ acao, em, tipo: item.tipo, leadId: item.leadId ?? null, inicioEm: item.inicioEm })

/** Fato gravado junto com a mudança; `null` = ela não interessa às conversões (sem lead, ou só responsável e observações). */
function factOfChange(current: IAppointment, $set: Record<string, unknown>, em: Date) {
    const next = { tipo: current.tipo, leadId: current.leadId, inicioEm: current.inicioEm, ...$set } as Pick<IAppointment, "tipo" | "leadId" | "inicioEm">
    if (!current.leadId && !next.leadId) return null
    if ($set.status === "cancelado") return factOf("cancelado", em, next)
    if ("tipo" in $set || "leadId" in $set) return factOf("alterado", em, next)
    return "inicioEm" in $set ? factOf("reagendado", em, next) : null
}

/** Campos retratados no fato: se um deles mudou desde a leitura, o fato calculado não vale. */
const FACT_FIELDS = ["tipo", "leadId", "inicioEm"] as const

async function applyChange(ctx: CompanyContext, current: IAppointment, $set: Record<string, unknown>, entry: IAppointmentHistoryEntry): Promise<IAppointment> {
    const fact = factOfChange(current, $set, entry.em)
    // O fato entra na fila sem tirar os anteriores; quem estava processando perde a reserva e relê tudo.
    const marker = fact ? Object.fromEntries(Object.entries({ ...newMarker(entry.em), ...(fact.acao === "alterado" ? { validoEm: fact.leadId ? entry.em : null } : {}) }).map(([key, value]) => [`marketing.${key}`, value])) : {}
    const guarded = $set.status === "cancelado" || FACT_FIELDS.some((field) => field in $set)
    const snapshot = guarded ? { tipo: current.tipo, leadId: current.leadId ?? null, inicioEm: current.inicioEm } : {}
    const updated = (await Appointment.findOneAndUpdate(
        { _id: current._id, companyId: ctx.companyId, status: "agendado", ...snapshot },
        { $set: { ...$set, ...marker }, $push: { historico: entry, ...(fact ? { "marketing.fatos": fact } : {}) }, _auditContext: createAuditContext(ctx.auth.authId) },
        { returnDocument: "after" },
    ).lean()) as IAppointment | null
    if (!updated) {
        const latest = (await Appointment.findOne({ _id: current._id, companyId: ctx.companyId }).lean()) as IAppointment | null
        throw latest?.status === "agendado" ? new DomainError(409, "O compromisso foi alterado por outra pessoa. Atualize e tente novamente.", "STALE_APPOINTMENT") : cancelled()
    }
    return updated
}

async function finish(ctx: CompanyContext, updated: IAppointment, extraUsers: string[] = []): Promise<AppointmentDto> {
    // Compromisso do tipo Visita: a visita planejada acompanha (issue #51).
    await syncPlannedVisit(ctx.companyId, updated)
    await notify(ctx, updated, extraUsers)
    return (await toDtos(ctx, [updated]))[0]!
}

export async function updateAppointment(ctx: CompanyContext, id: string, input: AppointmentUpdateData, now: Date = new Date()): Promise<AppointmentDto> {
    await dbConnect()
    const current = await findAppointment(ctx, id)
    if (current.status !== "agendado") throw cancelled()
    const $set: Record<string, unknown> = {}
    // Tipo trocado tem de estar ativo; o mesmo tipo (mesmo desativado) continua valendo.
    if (input.tipo !== undefined && input.tipo !== current.tipo) {
        await assertUsableType(ctx.companyId, input.tipo)
        $set.tipo = input.tipo
    }
    const data = input.data ?? current.data
    const inicio = input.inicio ?? current.inicio
    const fim = input.fim ?? current.fim
    const moved = data !== current.data || inicio !== current.inicio || fim !== current.fim
    if (moved) {
        assertEndAfterStart(inicio, fim)
        Object.assign($set, timeSet(data, inicio, fim))
    }
    if (input.observacoes !== undefined && input.observacoes !== current.observacoes) $set.observacoes = input.observacoes
    if (input.leadId !== undefined && String(input.leadId ?? "") !== String(current.leadId ?? "")) $set.leadId = await assertLeadOfClient(ctx, input.leadId, String(current.clientId))
    if (!Object.keys($set).length) return (await toDtos(ctx, [current]))[0]!
    const entry = moved ? historyEntry(ctx, "reagendado", now, { antes: slotLabel(current.data, current.inicio), depois: slotLabel(data, inicio) }) : historyEntry(ctx, "editado", now)
    const updated = await applyChange(ctx, current, $set, entry)
    await audit(ctx, id, "ATUALIZAR", { tipo: current.tipo, data: current.data, inicio: current.inicio, fim: current.fim }, { tipo: updated.tipo, data: updated.data, inicio: updated.inicio, fim: updated.fim })
    log(ctx).info({ appointmentId: id, campos: Object.keys($set) }, "[agenda] Compromisso alterado")
    return finish(ctx, updated)
}

/** Arrastar na Agenda: novo dia, início e fim (a tela mantém a duração). */
export async function rescheduleAppointment(ctx: CompanyContext, id: string, input: AppointmentRescheduleData, now: Date = new Date()): Promise<AppointmentDto> {
    return updateAppointment(ctx, id, input, now)
}

export async function cancelAppointment(ctx: CompanyContext, id: string, input: AppointmentCancelData, now: Date = new Date()): Promise<AppointmentDto> {
    await dbConnect()
    const current = await findAppointment(ctx, id)
    if (current.status !== "agendado") throw cancelled()
    const motivo = input.motivo?.trim() || null
    const updated = await applyChange(ctx, current, { status: "cancelado", motivoCancelamento: motivo }, historyEntry(ctx, "cancelado", now, { motivo }))
    await audit(ctx, id, "CANCELAR", { status: "agendado" }, { status: "cancelado", motivo })
    log(ctx).info({ appointmentId: id }, "[agenda] Compromisso cancelado")
    return finish(ctx, updated)
}

export async function reassignAppointment(ctx: CompanyContext, id: string, responsavelId: string, now: Date = new Date()): Promise<AppointmentDto> {
    await dbConnect()
    const current = await findAppointment(ctx, id)
    if (current.status !== "agendado") throw cancelled()
    if (String(current.responsavelId) === responsavelId) return (await toDtos(ctx, [current]))[0]!
    if (!(await canSeeTeamAgenda(ctx))) throw new DomainError(403, "Você não tem permissão para repassar compromissos", "AGENDA_SELF_ONLY")
    const responsavel = await resolveResponsible(ctx, responsavelId, current)
    const names = await responsibleNames(ctx.companyId)
    const updated = await applyChange(ctx, current, { responsavelId: new Types.ObjectId(responsavel.id) }, historyEntry(ctx, "repassado", now, { deNome: names.get(String(current.responsavelId)) ?? "Sem acesso", paraNome: responsavel.nome }))
    await audit(ctx, id, "ATRIBUIR", { responsavelId: String(current.responsavelId) }, { responsavelId: responsavel.id })
    log(ctx).info({ appointmentId: id, responsavelId: responsavel.id }, "[agenda] Compromisso repassado")
    return finish(ctx, updated, [String(current.responsavelId)])
}
