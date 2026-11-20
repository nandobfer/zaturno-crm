import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Client } from "@/lib/db/models/Client"
import { Task, type ITask, type ITaskHistoryEntry } from "@/lib/db/models/Task"
import { recordAudit } from "@/lib/audit/record"
import { DomainError, fieldDomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { createAuditContext } from "@/lib/db/plugins/audit.plugin"
import { loggerFor } from "@/lib/logger"
import { publishCompanyEvent, userChannel } from "@/lib/pusher/channels"
import { brasiliaDay } from "@/features/offers/constants"
import { findScopedClient } from "@/features/clients/services/client-access"
import { searchRegex } from "@/features/clients/utils/search"
import { actorName, agendaItemFilter, agendaVisibilityFilter, assertLeadOfClient, canSeeTeamAgenda, resolveResponsible, responsibleNames } from "@/features/agenda/services/agenda-access"
import { TASKS_EVENT, taskStatus, type TaskHistoryType } from "../constants"
import type { TaskCancelData, TaskData, TaskPostponeData, TaskQuery, TaskReassignData, TaskUpdateData } from "../schemas"
import type { TaskDto, TaskListResponse } from "../types"
import { touchClientContact } from "@/features/clients/services/client-contact"

/**
 * Tarefas do vendedor (issue #89). O vendedor cria só para si; o gerente cria e repassa para os
 * vendedores das filiais dele (o repasse fica no histórico). Concluir, Adiar (novo prazo) e
 * Cancelar (com motivo). "Atrasada" é derivada do prazo (dia de Brasília).
 */

type Filter = Record<string, unknown>

const notFound = () => new DomainError(404, "Tarefa não encontrada")
const notOpen = () => new DomainError(409, "A tarefa já foi concluída ou cancelada.", "TASK_NOT_OPEN")
const pastDeadline = () => fieldDomainError(422, "O prazo não pode ser antes de hoje.", "TASK_PAST_DEADLINE", "prazo")

export const todayBrasilia = (now: Date = new Date()) => brasiliaDay(now)

function toDto(task: ITask, names: { clients: Map<string, string>; users: Map<string, string> }, today: string): TaskDto {
    return {
        id: String(task._id),
        titulo: task.titulo,
        clientId: String(task.clientId),
        clientNome: names.clients.get(String(task.clientId)) ?? "Cliente sem acesso",
        leadId: task.leadId ? String(task.leadId) : null,
        prazo: task.prazo,
        status: taskStatus(task.status, task.prazo, today),
        responsavelId: String(task.responsavelId),
        responsavelNome: names.users.get(String(task.responsavelId)) ?? null,
        motivoCancelamento: task.motivoCancelamento ?? null,
        concluidaEm: task.concluidaEm ? new Date(task.concluidaEm).toISOString() : null,
        criadaEm: new Date(task.createdAt ?? task.historico[0]?.em ?? Date.now()).toISOString(),
        historico: (task.historico ?? []).map((entry) => ({
            tipo: entry.tipo,
            em: new Date(entry.em).toISOString(),
            porNome: entry.porNome,
            deNome: entry.deNome ?? null,
            paraNome: entry.paraNome ?? null,
            prazoAnterior: entry.prazoAnterior ?? null,
            prazoNovo: entry.prazoNovo ?? null,
            motivo: entry.motivo ?? null,
        })),
    }
}

async function namesFor(companyId: string, tasks: readonly ITask[]) {
    const clientIds = [...new Set(tasks.map((task) => String(task.clientId)))]
    const [clients, users] = await Promise.all([
        clientIds.length ? Client.find({ companyId, _id: { $in: clientIds.map((id) => new Types.ObjectId(id)) } }).select("razaoSocial").lean() : Promise.resolve([]),
        responsibleNames(companyId),
    ])
    return { clients: new Map(clients.map((client) => [String(client._id), client.razaoSocial as string])), users }
}

async function toDtos(ctx: CompanyContext, tasks: readonly ITask[], now: Date): Promise<TaskDto[]> {
    const names = await namesFor(ctx.companyId, tasks)
    const today = todayBrasilia(now)
    return tasks.map((task) => toDto(task, names, today))
}

function situationFilter(situacao: TaskQuery["situacao"], today: string): { filter: Filter; sort: Record<string, 1 | -1> } {
    switch (situacao) {
        case "pendentes":
            return { filter: { status: "aberta" }, sort: { prazo: 1, _id: 1 } }
        case "atrasadas":
            return { filter: { status: "aberta", prazo: { $lt: today } }, sort: { prazo: 1, _id: 1 } }
        case "ate_hoje":
            return { filter: { status: "aberta", prazo: { $lte: today } }, sort: { prazo: 1, _id: 1 } }
        case "concluidas":
            return { filter: { status: "concluida" }, sort: { concluidaEm: -1, _id: -1 } }
        case "canceladas":
            return { filter: { status: "cancelada" }, sort: { updatedAt: -1, _id: -1 } }
        default:
            return { filter: {}, sort: { prazo: -1, _id: -1 } }
    }
}

export async function listTasks(ctx: CompanyContext, query: TaskQuery, now: Date = new Date()): Promise<TaskListResponse> {
    await dbConnect()
    const podeVerEquipe = await canSeeTeamAgenda(ctx)
    const and: Filter[] = [await agendaVisibilityFilter(ctx, query.visao, query.visao === "equipe" ? (query.vendedor ?? []) : [])]
    const { filter, sort } = situationFilter(query.situacao, todayBrasilia(now))
    and.push(filter)
    if (query.clientId) and.push({ clientId: new Types.ObjectId(query.clientId) })
    const regex = query.busca ? searchRegex(query.busca) : null
    if (regex) and.push({ titulo: regex })
    const where = { $and: and }
    const [rows, total] = await Promise.all([
        Task.find(where).sort(sort).skip(query.offset).limit(query.limit).lean() as Promise<ITask[]>,
        Task.countDocuments(where),
    ])
    const end = query.offset + rows.length
    return { items: await toDtos(ctx, rows, now), total, nextOffset: end < total ? end : null, visao: query.visao, podeVerEquipe }
}

async function findTask(ctx: CompanyContext, id: string): Promise<ITask> {
    if (!Types.ObjectId.isValid(id)) throw notFound()
    const task = (await Task.findOne({ $and: [await agendaItemFilter(ctx), { _id: new Types.ObjectId(id) }] }).lean()) as ITask | null
    if (!task) throw notFound()
    return task
}

export async function getTask(ctx: CompanyContext, id: string, now: Date = new Date()): Promise<TaskDto> {
    await dbConnect()
    const [dto] = await toDtos(ctx, [await findTask(ctx, id)], now)
    return dto!
}

function historyEntry(ctx: CompanyContext, tipo: TaskHistoryType, now: Date, extra: Partial<ITaskHistoryEntry> = {}): ITaskHistoryEntry {
    return { tipo, em: now, porId: new Types.ObjectId(ctx.auth.userId), porNome: actorName(ctx), ...extra }
}

async function notify(ctx: CompanyContext, task: Pick<ITask, "_id" | "clientId" | "filialId" | "responsavelId">, extraUsers: string[] = []) {
    const users = [...new Set([String(task.responsavelId), ...extraUsers])]
    await publishCompanyEvent({
        companyId: ctx.companyId,
        filialId: task.filialId ? String(task.filialId) : null,
        event: TASKS_EVENT,
        payload: { taskId: String(task._id), clientId: String(task.clientId) },
        extraChannels: users.map(userChannel),
    })
}

function audit(ctx: CompanyContext, taskId: string, acao: "CRIAR" | "ATUALIZAR" | "ATRIBUIR" | "CANCELAR", antes: Record<string, unknown> | undefined, depois: Record<string, unknown>) {
    return recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: "Tarefa", entidadeId: taskId, acao, antes, depois })
}

const log = (ctx: CompanyContext) => loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId })

export async function createTask(ctx: CompanyContext, input: TaskData, now: Date = new Date()): Promise<TaskDto> {
    await dbConnect()
    if (input.prazo < todayBrasilia(now)) throw pastDeadline()
    const client = await findScopedClient(ctx, input.clientId)
    const responsavel = await resolveResponsible(ctx, input.responsavelId, client)
    const leadId = await assertLeadOfClient(ctx, input.leadId, input.clientId)
    const historico = [historyEntry(ctx, "criada", now)]
    // Criada para outra pessoa: o repasse fica no histórico.
    if (responsavel.id !== ctx.auth.userId) historico.push(historyEntry(ctx, "repassada", now, { deNome: actorName(ctx), paraNome: responsavel.nome }))
    const task = new Task({
        companyId: ctx.companyId,
        filialId: client.filialId ?? null,
        clientId: client._id,
        leadId,
        titulo: input.titulo,
        prazo: input.prazo,
        responsavelId: new Types.ObjectId(responsavel.id),
        status: "aberta",
        criadoPorId: new Types.ObjectId(ctx.auth.userId),
        historico,
    })
    task.set("_auditContext", createAuditContext(ctx.auth.authId))
    await task.save()
    const saved = task.toObject() as ITask
    await audit(ctx, String(saved._id), "CRIAR", undefined, { titulo: saved.titulo, clientId: String(saved.clientId), prazo: saved.prazo, responsavelId: responsavel.id })
    log(ctx).info({ taskId: String(saved._id), clientId: String(saved.clientId) }, "[tasks] Tarefa criada")
    await notify(ctx, saved)
    const [dto] = await toDtos(ctx, [saved], now)
    return dto!
}

/** Aplica a mudança (só se a tarefa ainda estiver como `expectedStatus`) e devolve a tarefa atualizada. */
async function applyChange(ctx: CompanyContext, current: ITask, $set: Record<string, unknown>, entry: ITaskHistoryEntry | null, onlyOpen = true): Promise<ITask> {
    const update: Record<string, unknown> = { $set, _auditContext: createAuditContext(ctx.auth.authId) }
    if (entry) update.$push = { historico: entry }
    const updated = (await Task.findOneAndUpdate({ _id: current._id, companyId: ctx.companyId, ...(onlyOpen ? { status: "aberta" } : {}) }, update, { returnDocument: "after" }).lean()) as ITask | null
    if (!updated) throw onlyOpen ? notOpen() : notFound()
    return updated
}

async function finish(ctx: CompanyContext, updated: ITask, now: Date, extraUsers: string[] = []): Promise<TaskDto> {
    await notify(ctx, updated, extraUsers)
    const [dto] = await toDtos(ctx, [updated], now)
    return dto!
}

export async function updateTask(ctx: CompanyContext, id: string, input: TaskUpdateData, now: Date = new Date()): Promise<TaskDto> {
    await dbConnect()
    const current = await findTask(ctx, id)
    if (current.status !== "aberta") throw notOpen()
    const $set: Record<string, unknown> = {}
    if (input.titulo !== undefined && input.titulo !== current.titulo) $set.titulo = input.titulo
    if (input.prazo !== undefined && input.prazo !== current.prazo) {
        if (input.prazo < todayBrasilia(now)) throw pastDeadline()
        $set.prazo = input.prazo
    }
    if (input.leadId !== undefined && String(input.leadId ?? "") !== String(current.leadId ?? "")) $set.leadId = await assertLeadOfClient(ctx, input.leadId, String(current.clientId))
    if (!Object.keys($set).length) return (await toDtos(ctx, [current], now))[0]!
    const entry = $set.prazo ? historyEntry(ctx, "adiada", now, { prazoAnterior: current.prazo, prazoNovo: input.prazo }) : historyEntry(ctx, "editada", now)
    const updated = await applyChange(ctx, current, $set, entry)
    await audit(ctx, id, "ATUALIZAR", { titulo: current.titulo, prazo: current.prazo }, { titulo: updated.titulo, prazo: updated.prazo })
    log(ctx).info({ taskId: id, campos: Object.keys($set) }, "[tasks] Tarefa alterada")
    return finish(ctx, updated, now)
}

export async function completeTask(ctx: CompanyContext, id: string, now: Date = new Date()): Promise<TaskDto> {
    await dbConnect()
    const current = await findTask(ctx, id)
    if (current.status !== "aberta") throw notOpen()
    const updated = await applyChange(ctx, current, { status: "concluida", concluidaEm: now }, historyEntry(ctx, "concluida", now))
    await audit(ctx, id, "ATUALIZAR", { status: "aberta" }, { status: "concluida" })
    // Tarefa concluída no cliente conta como contato da carteira (issue #88).
    await touchClientContact(ctx.companyId, current.clientId, now)
    log(ctx).info({ taskId: id }, "[tasks] Tarefa concluída")
    return finish(ctx, updated, now)
}

export async function postponeTask(ctx: CompanyContext, id: string, input: TaskPostponeData, now: Date = new Date()): Promise<TaskDto> {
    await dbConnect()
    const current = await findTask(ctx, id)
    if (current.status !== "aberta") throw notOpen()
    if (input.prazo < todayBrasilia(now)) throw pastDeadline()
    if (input.prazo === current.prazo) throw fieldDomainError(422, "Escolha um prazo diferente do atual.", "TASK_SAME_DEADLINE", "prazo")
    const updated = await applyChange(ctx, current, { prazo: input.prazo }, historyEntry(ctx, "adiada", now, { prazoAnterior: current.prazo, prazoNovo: input.prazo }))
    await audit(ctx, id, "ATUALIZAR", { prazo: current.prazo }, { prazo: input.prazo })
    log(ctx).info({ taskId: id }, "[tasks] Tarefa adiada")
    return finish(ctx, updated, now)
}

export async function cancelTask(ctx: CompanyContext, id: string, input: TaskCancelData, now: Date = new Date()): Promise<TaskDto> {
    await dbConnect()
    const current = await findTask(ctx, id)
    if (current.status !== "aberta") throw notOpen()
    const updated = await applyChange(ctx, current, { status: "cancelada", motivoCancelamento: input.motivo }, historyEntry(ctx, "cancelada", now, { motivo: input.motivo }))
    await audit(ctx, id, "CANCELAR", { status: "aberta" }, { status: "cancelada", motivo: input.motivo })
    log(ctx).info({ taskId: id }, "[tasks] Tarefa cancelada")
    return finish(ctx, updated, now)
}

export async function reassignTask(ctx: CompanyContext, id: string, input: TaskReassignData, now: Date = new Date()): Promise<TaskDto> {
    await dbConnect()
    const current = await findTask(ctx, id)
    if (current.status !== "aberta") throw notOpen()
    if (String(current.responsavelId) === input.responsavelId) return (await toDtos(ctx, [current], now))[0]!
    if (!(await canSeeTeamAgenda(ctx))) throw new DomainError(403, "Você não tem permissão para repassar tarefas", "AGENDA_SELF_ONLY")
    const responsavel = await resolveResponsible(ctx, input.responsavelId, current)
    const names = await responsibleNames(ctx.companyId)
    const deNome = names.get(String(current.responsavelId)) ?? "Sem acesso"
    const updated = await applyChange(ctx, current, { responsavelId: new Types.ObjectId(responsavel.id) }, historyEntry(ctx, "repassada", now, { deNome, paraNome: responsavel.nome }))
    await audit(ctx, id, "ATRIBUIR", { responsavelId: String(current.responsavelId) }, { responsavelId: responsavel.id })
    log(ctx).info({ taskId: id, responsavelId: responsavel.id }, "[tasks] Tarefa repassada")
    return finish(ctx, updated, now, [String(current.responsavelId)])
}
