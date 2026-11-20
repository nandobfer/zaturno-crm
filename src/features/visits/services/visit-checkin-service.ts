import { randomUUID } from "crypto"
import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Client, type IClient } from "@/lib/db/models/Client"
import { Proposal } from "@/lib/db/models/Proposal"
import { Visit, type IVisit, type IVisitAnswer } from "@/lib/db/models/Visit"
import { recordAudit } from "@/lib/audit/record"
import { DomainError, fieldDomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { createAuditContext } from "@/lib/db/plugins/audit.plugin"
import { distanceLabel, distanceMeters } from "@/lib/geo/distance"
import { loggerFor } from "@/lib/logger"
import { publishCompanyEvent } from "@/lib/pusher/channels"
import { isVisitPhotoKey, visitPhotoPrefix } from "@/lib/storage/keys"
import { getUploadUrl } from "@/lib/storage/s3"
import { findScopedClient } from "@/features/clients/services/client-access"
import { touchClientContact } from "@/features/clients/services/client-contact"
import { brasiliaDay, brasiliaDayEnd } from "@/features/offers/constants"
import { OTHER_REASON_ID, VISIT_CLOCK_TOLERANCE_MS, VISIT_ALREADY_CLOSED_MESSAGE, VISIT_IN_PROGRESS_MESSAGE, VISIT_MISSED_MESSAGE, VISIT_OUT_OF_RADIUS_MESSAGE, VISITS_EVENT, type VisitResult, type VisitStatus } from "../constants"
import type { CheckinData, CheckoutData, VisitUploadUrlData } from "../schemas"
import type { CheckoutResponse, ClientVisitSummaryDto, VisitDto, VisitSettingsDto } from "../types"
import { suggestNextStep } from "../utils/next-step"
import { visitCycleBadge, visitCycleState } from "../utils/visit-cycle"
import { visitAnswersSchema } from "../utils/visit-form"
import { visitDurationMinutes } from "../utils/visit-format"
import { publishVisitChanged } from "./events"
import { visitDtos } from "./visit-dto"
import { assertVisitsEnabled, getVisitSettings } from "./visit-settings-service"
import { earliestDeviceInstant, visitIdFilter, visitNotFound } from "./visit-service"

/**
 * Check-in e check-out (issue #51). O horário é o real do aparelho (o envio pode chegar depois, sem internet);
 * o id da visita é gerado no aparelho, então o reenvio não duplica. Uma visita em andamento por vez (índice
 * único). Localização ou foto é obrigatória; fora do raio exige justificativa; cliente sem localização ganha a
 * do primeiro check-in com localização. O check-out grava o resultado, o formulário da empresa e a duração,
 * conta como contato da carteira (Devolução ao Bolsão) e devolve o próximo passo sugerido.
 */

/** Status que um check-in realiza: a planejada e, com o check-in atrasado ligado, a "Não realizada". */
const plannedStatuses = (settings: VisitSettingsDto): VisitStatus[] => (settings.checkinAtrasado ? ["planejada", "nao_realizada"] : ["planejada"])

const log = (ctx: CompanyContext) => loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId })

export const viewAsReadOnly = () => new DomainError(403, "Ao visualizar como outra pessoa, não é possível fazer check-in nem check-out.", "VIEW_AS_READ_ONLY")

function assertActsAsSelf(ctx: CompanyContext) {
    if (ctx.auth.viewAs) throw viewAsReadOnly()
}

const isDuplicateKey = (error: unknown) => (error as { code?: number } | null)?.code === 11000

/** Horário do aparelho aceito: até 5 min no futuro e não antes do dia anterior. */
function deviceInstant(value: string, now: Date, field: string, offline = false): Date {
    const em = new Date(value)
    if (em.getTime() > now.getTime() + VISIT_CLOCK_TOLERANCE_MS) throw fieldDomainError(422, "O horário do aparelho está adiantado. Confira a data e a hora.", "VISIT_CLOCK_AHEAD", field)
    if (em < earliestDeviceInstant(brasiliaDay(now), offline)) throw fieldDomainError(422, "Este registro é antigo demais para ser enviado.", "VISIT_TOO_OLD", field)
    return em
}

function assertPhotoKeys(ctx: CompanyContext, keys: readonly string[], ids: readonly string[], field: string) {
    for (const key of keys) {
        if (!ids.some((id) => isVisitPhotoKey(key, ctx.companyId, id))) throw fieldDomainError(422, "Foto inválida. Envie a foto de novo.", "VISIT_PHOTO_INVALID", field)
    }
}

/** URL assinada para o aparelho enviar uma foto da visita direto ao storage. */
export async function createVisitPhotoUploadUrl(ctx: CompanyContext, input: VisitUploadUrlData): Promise<{ uploadUrl: string; key: string }> {
    await dbConnect()
    assertActsAsSelf(ctx)
    const existing = (await Visit.findOne(visitIdFilter(input.visitId)).select("companyId vendedorId").lean()) as Pick<IVisit, "companyId" | "vendedorId"> | null
    if (existing && (String(existing.companyId) !== ctx.companyId || String(existing.vendedorId) !== ctx.auth.subjectId)) throw visitNotFound()
    const extension = input.mimeType === "image/png" ? "png" : input.mimeType === "image/webp" ? "webp" : "jpg"
    const key = `${visitPhotoPrefix(ctx.companyId, input.visitId)}${randomUUID()}.${extension}`
    try {
        return { uploadUrl: await getUploadUrl(key, input.mimeType, 900, "browser", input.size), key }
    } catch {
        throw new DomainError(503, "O armazenamento de arquivos não está configurado. Fale com o administrador.", "STORAGE_UNAVAILABLE")
    }
}

async function openVisitOf(ctx: CompanyContext): Promise<IVisit | null> {
    return (await Visit.findOne({ companyId: new Types.ObjectId(ctx.companyId), vendedorId: new Types.ObjectId(ctx.auth.subjectId), status: "em_andamento" }).lean()) as IVisit | null
}

async function inProgressError(ctx: CompanyContext, open: Pick<IVisit, "_id" | "clientId">): Promise<DomainError> {
    const client = await Client.findOne({ _id: open.clientId, companyId: ctx.companyId }).select("razaoSocial").lean()
    const nome = (client?.razaoSocial as string | undefined) ?? "outro cliente"
    return new DomainError(409, VISIT_IN_PROGRESS_MESSAGE(nome), "VISIT_IN_PROGRESS", { visitId: String(open._id), clientNome: nome })
}

/**
 * Visita planejada que este check-in realiza: a do compromisso ou a de hoje do mesmo cliente. Compromisso com a
 * visita já encerrada recusa (409), em vez de criar outra visita "na hora" (issue #51): realizada, sem check-out
 * ou em andamento → `VISIT_ALREADY_CLOSED`; não realizada sem o check-in atrasado ligado → `VISIT_MISSED`.
 */
async function plannedVisit(ctx: CompanyContext, input: CheckinData, day: string, settings: VisitSettingsDto): Promise<IVisit | null> {
    const statuses = plannedStatuses(settings)
    const base = { companyId: new Types.ObjectId(ctx.companyId), vendedorId: new Types.ObjectId(ctx.auth.subjectId), clientId: new Types.ObjectId(input.clientId) }
    if (input.appointmentId) {
        const linked = (await Visit.findOne({ ...base, appointmentId: new Types.ObjectId(input.appointmentId), status: { $ne: "cancelada" } })
            .sort({ createdAt: -1 })
            .lean()) as IVisit | null
        if (linked) {
            if (statuses.includes(linked.status)) return linked
            // Check-in feito no próprio dia planejado e enviado depois da meia-noite (fila sem internet): a rotina já
            // marcou "Não realizada", mas a visita foi feita no dia — realiza-a com o horário real.
            if (linked.status === "nao_realizada" && linked.data === day) return linked
            if (linked.status === "nao_realizada") throw new DomainError(409, VISIT_MISSED_MESSAGE, "VISIT_MISSED", { visitId: String(linked._id) })
            throw new DomainError(409, VISIT_ALREADY_CLOSED_MESSAGE, "VISIT_ALREADY_CLOSED", { visitId: String(linked._id) })
        }
    }
    return (await Visit.findOne({ ...base, status: { $in: statuses }, data: day }).sort({ planejadaInicio: 1 }).lean()) as IVisit | null
}

function radiusCheck(client: IClient, input: CheckinData, settings: VisitSettingsDto) {
    const known = client.localizacao
    if (!known || !input.localizacao) return { distanciaMetros: null, raioMetros: null, foraDoRaio: false, justificativaPendente: false }
    const distanciaMetros = distanceMeters({ latitude: known.latitude, longitude: known.longitude }, input.localizacao)
    const foraDoRaio = distanciaMetros > settings.raioMetros
    // Registro feito sem internet: o aparelho pode não conhecer a localização do cliente e não ter pedido a
    // justificativa. Grava com a justificativa pendente em vez de recusar (a fila apagaria o check-in).
    if (foraDoRaio && !input.justificativa?.trim() && input.offline) return { distanciaMetros, raioMetros: settings.raioMetros, foraDoRaio, justificativaPendente: true }
    if (foraDoRaio && !input.justificativa?.trim()) {
        const message = VISIT_OUT_OF_RADIUS_MESSAGE(distanceLabel(distanciaMetros))
        throw new DomainError(422, message, "VISIT_JUSTIFICATION_REQUIRED", { fieldErrors: [{ field: "justificativa", reason: message }], distanciaMetros, raioMetros: settings.raioMetros })
    }
    return { distanciaMetros, raioMetros: settings.raioMetros, foraDoRaio, justificativaPendente: false }
}

export async function checkIn(ctx: CompanyContext, input: CheckinData, now: Date = new Date()): Promise<VisitDto> {
    await dbConnect()
    assertActsAsSelf(ctx)
    // Reenvio (fila sem internet): a mesma visita volta como está.
    const replay = (await Visit.findOne({ companyId: new Types.ObjectId(ctx.companyId), ...visitIdFilter(input.id) }).lean()) as IVisit | null
    if (replay?.checkin) {
        if (String(replay.vendedorId) !== ctx.auth.subjectId) throw visitNotFound()
        return (await visitDtos(ctx.companyId, [replay]))[0]!
    }
    const settings = await assertVisitsEnabled(ctx.companyId)
    const client = await findScopedClient(ctx, input.clientId)
    const em = deviceInstant(input.em, now, "em", input.offline === true)
    assertPhotoKeys(ctx, input.fotos, [input.id], "fotos")
    const day = brasiliaDay(em)
    const planned = await plannedVisit(ctx, input, day, settings)
    const radius = radiusCheck(client, input, settings)
    const open = await openVisitOf(ctx)
    if (open) throw await inProgressError(ctx, open)

    const definiuLocalizacaoCliente = !client.localizacao && Boolean(input.localizacao)
    const checkin = {
        em,
        recebidoEm: now,
        offline: input.offline === true,
        localizacao: input.localizacao ? { latitude: input.localizacao.latitude, longitude: input.localizacao.longitude, precisao: input.localizacao.precisao ?? null } : null,
        fotos: input.fotos,
        ...radius,
        justificativa: radius.foraDoRaio && !radius.justificativaPendente ? input.justificativa!.trim() : null,
        definiuLocalizacaoCliente,
    }
    let saved: IVisit | null
    try {
        if (planned) {
            saved = (await Visit.findOneAndUpdate(
                { _id: planned._id, status: { $in: planned.status === "nao_realizada" ? ["nao_realizada"] : plannedStatuses(settings) } },
                { $set: { status: "em_andamento", checkin, aliasId: input.id }, _auditContext: createAuditContext(ctx.auth.authId) },
                { returnDocument: "after" },
            ).lean()) as IVisit | null
        } else {
            const doc = new Visit({
                _id: new Types.ObjectId(input.id),
                companyId: ctx.companyId,
                filialId: client.filialId ?? null,
                clientId: client._id,
                vendedorId: new Types.ObjectId(ctx.auth.subjectId),
                origem: "na_hora",
                status: "em_andamento",
                data: day,
                checkin,
                criadoPorId: new Types.ObjectId(ctx.auth.userId),
            })
            doc.set("_auditContext", createAuditContext(ctx.auth.authId))
            await doc.save()
            saved = doc.toObject() as IVisit
        }
    } catch (error) {
        if (!isDuplicateKey(error)) throw error
        const other = await openVisitOf(ctx)
        if (other) throw await inProgressError(ctx, other)
        throw error
    }
    if (!saved) throw new DomainError(409, "Esta visita mudou enquanto você fazia o check-in. Tente de novo.", "VISIT_CHANGED")

    if (definiuLocalizacaoCliente && input.localizacao) {
        const localizacao = { latitude: input.localizacao.latitude, longitude: input.localizacao.longitude, origem: "checkin", atualizadoEm: now, porId: new Types.ObjectId(ctx.auth.userId) }
        // Só grava se continuar sem localização (dois check-ins juntos não se sobrescrevem).
        const result = await Client.updateOne({ _id: client._id, companyId: ctx.companyId, localizacao: null }, { $set: { localizacao } })
        if (result.modifiedCount) {
            await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: "Cliente", entidadeId: String(client._id), acao: "ATUALIZAR", antes: { localizacao: null }, depois: { localizacao: { latitude: localizacao.latitude, longitude: localizacao.longitude, origem: "checkin", visitId: String(saved._id) } } })
        }
    }
    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: "Visita",
        entidadeId: String(saved._id),
        acao: "CHECKIN",
        depois: { clientId: String(client._id), em: em.toISOString(), localizacao: checkin.localizacao, fotos: checkin.fotos.length, distanciaMetros: checkin.distanciaMetros, foraDoRaio: checkin.foraDoRaio, justificativa: checkin.justificativa, justificativaPendente: checkin.justificativaPendente, offline: checkin.offline },
    })
    log(ctx).info({ visitId: String(saved._id), clientId: String(client._id), offline: checkin.offline, foraDoRaio: checkin.foraDoRaio }, "[visitas] Check-in")
    await publishVisitChanged(ctx.companyId, saved)
    return (await visitDtos(ctx.companyId, [saved]))[0]!
}

async function linkedProposal(visit: IVisit, checkoutEm: Date, proposalId: string | null | undefined) {
    const window = { companyId: visit.companyId, clientId: visit.clientId, createdAt: { $gte: visit.checkin!.em, $lte: new Date(Math.max(checkoutEm.getTime(), Date.now())) } }
    if (proposalId) {
        const chosen = await Proposal.findOne({ ...window, _id: new Types.ObjectId(proposalId) }).select("numero versao validaAte").lean()
        if (!chosen) throw fieldDomainError(422, "Escolha uma proposta criada durante a visita.", "VISIT_PROPOSAL_INVALID", "proposalId")
        return chosen
    }
    return Proposal.findOne(window).sort({ createdAt: -1 }).select("numero versao validaAte").lean()
}

function resolveReason(input: CheckoutData, settings: VisitSettingsDto) {
    if (input.resultado !== "sem_venda") return null
    const reason = settings.motivosSemVenda.find((item) => item.id === input.motivo?.id)
    if (!reason) throw fieldDomainError(422, "Escolha o motivo", "VISIT_REASON_INVALID", "motivo.id")
    const texto = input.motivo?.texto?.trim() || null
    if (reason.id === OTHER_REASON_ID && !texto) throw fieldDomainError(422, "Descreva o motivo", "VISIT_REASON_TEXT_REQUIRED", "motivo.texto")
    return { id: reason.id, nome: reason.nome, texto }
}

function resolveAnswers(ctx: CompanyContext, input: CheckoutData, settings: VisitSettingsDto, photoIds: string[]): IVisitAnswer[] {
    const parsed = visitAnswersSchema(settings.formulario).safeParse(input.respostas ?? {})
    if (!parsed.success) {
        const issue = parsed.error.issues[0]!
        throw fieldDomainError(422, issue.message, "VISIT_FORM_INVALID", `respostas.${String(issue.path[0] ?? "")}`)
    }
    const values = parsed.data as Record<string, unknown>
    return settings.formulario.map((field) => {
        const valor = values[field.id] ?? null
        if (field.tipo === "fotos" && Array.isArray(valor)) assertPhotoKeys(ctx, valor as string[], photoIds, `respostas.${field.id}`)
        return { campoId: field.id, nome: field.nome, tipo: field.tipo, valor: typeof valor === "string" ? valor.trim() : valor }
    })
}

export async function checkOut(ctx: CompanyContext, id: string, input: CheckoutData, now: Date = new Date()): Promise<CheckoutResponse> {
    await dbConnect()
    assertActsAsSelf(ctx)
    const visit = (await Visit.findOne({ companyId: new Types.ObjectId(ctx.companyId), vendedorId: new Types.ObjectId(ctx.auth.subjectId), ...visitIdFilter(id) }).lean()) as IVisit | null
    if (!visit || !visit.checkin) throw visitNotFound()
    const settings = await getVisitSettings(ctx.companyId)
    // Reenvio da fila: o check-out já gravado volta como está.
    if (visit.checkout) {
        if (new Date(visit.checkout.em).getTime() === new Date(input.em).getTime()) return { visit: (await visitDtos(ctx.companyId, [visit]))[0]!, proximoPasso: null }
        throw new DomainError(409, "Esta visita já teve o check-out.", "VISIT_ALREADY_CLOSED")
    }
    const em = deviceInstant(input.em, now, "em", input.offline === true)
    if (em < new Date(visit.checkin.em)) throw fieldDomainError(422, "O check-out não pode ser antes do check-in.", "VISIT_CHECKOUT_BEFORE_CHECKIN", "em")
    // Fechada à meia-noite sem check-out: aceita o check-out feito (sem internet) ainda no dia do check-in.
    const lateAfterClose = visit.status === "sem_checkout"
    if (lateAfterClose && em > brasiliaDayEnd(brasiliaDay(visit.checkin.em))) throw new DomainError(409, "Esta visita foi fechada à meia-noite sem check-out.", "VISIT_CLOSED_WITHOUT_CHECKOUT")
    if (!lateAfterClose && visit.status !== "em_andamento") throw new DomainError(409, "Esta visita não está em andamento.", "VISIT_NOT_IN_PROGRESS")

    const photoIds = [String(visit._id), ...(visit.aliasId ? [visit.aliasId] : [])]
    assertPhotoKeys(ctx, input.fotos ?? [], photoIds, "fotos")
    const motivo = resolveReason(input, settings)
    const respostas = resolveAnswers(ctx, input, settings, photoIds)
    const proposal = input.resultado === "proposta" ? await linkedProposal(visit, em, input.proposalId) : null
    const checkout = {
        em,
        recebidoEm: now,
        offline: input.offline === true,
        resultado: input.resultado as VisitResult,
        motivo,
        proposalId: proposal?._id ?? null,
        respostas,
        fotos: input.fotos ?? [],
        duracaoMin: visitDurationMinutes(visit.checkin.em, em),
        aposFechamento: lateAfterClose,
    }
    const saved = (await Visit.findOneAndUpdate(
        { _id: visit._id, status: visit.status, checkout: null },
        { $set: { status: "realizada", checkout, fechadaAutomaticamenteEm: null }, _auditContext: createAuditContext(ctx.auth.authId) },
        { returnDocument: "after" },
    ).lean()) as IVisit | null
    if (!saved) throw new DomainError(409, "Esta visita mudou enquanto você fazia o check-out. Atualize a tela.", "VISIT_CHANGED")

    await Client.updateOne({ _id: visit.clientId, companyId: ctx.companyId }, { $max: { ultimaVisitaEm: em } })
    await touchClientContact(ctx.companyId, visit.clientId, em)
    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: "Visita",
        entidadeId: String(saved._id),
        acao: "CHECKOUT",
        antes: { status: visit.status },
        depois: { status: "realizada", resultado: checkout.resultado, motivo: motivo?.nome ?? null, proposalId: proposal ? String(proposal._id) : null, duracaoMin: checkout.duracaoMin, fotos: checkout.fotos.length, offline: checkout.offline, aposFechamento: lateAfterClose },
    })
    log(ctx).info({ visitId: String(saved._id), resultado: checkout.resultado, duracaoMin: checkout.duracaoMin }, "[visitas] Check-out")
    await publishVisitChanged(ctx.companyId, saved)

    const client = await Client.findOne({ _id: visit.clientId, companyId: ctx.companyId }).select("importancia").lean()
    const prazoCicloDias = visitCycleState(em, client?.importancia?.nivel ?? null, settings.ciclo, em).prazoDias
    const proximoPasso = suggestNextStep({
        resultado: checkout.resultado,
        hoje: brasiliaDay(em),
        prazoCicloDias,
        proposta: proposal ? { numero: proposal.versao > 1 ? `${proposal.numero} v${proposal.versao}` : proposal.numero, validaAte: brasiliaDay(proposal.validaAte) } : null,
    })
    return { visit: (await visitDtos(ctx.companyId, [saved]))[0]!, proximoPasso }
}

/** Correção da localização do cliente na ficha (`clients.edit`), auditada. */
export async function correctClientLocation(ctx: CompanyContext, clientId: string, input: { latitude: number; longitude: number }, now: Date = new Date()) {
    await dbConnect()
    const client = await findScopedClient(ctx, clientId)
    const before = client.localizacao ? { latitude: client.localizacao.latitude, longitude: client.localizacao.longitude, origem: client.localizacao.origem } : null
    const localizacao = { latitude: input.latitude, longitude: input.longitude, origem: "manual" as const, atualizadoEm: now, porId: new Types.ObjectId(ctx.auth.userId) }
    await Client.updateOne({ _id: client._id, companyId: ctx.companyId }, { $set: { localizacao } })
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: "Cliente", entidadeId: String(client._id), acao: "ATUALIZAR", antes: { localizacao: before }, depois: { localizacao: { latitude: input.latitude, longitude: input.longitude, origem: "manual" } } })
    log(ctx).info({ clientId: String(client._id) }, "[visitas] Localização do cliente corrigida")
    // A ficha e as telas de visita refazem a leitura (a localização entra no raio do aparelho).
    await publishCompanyEvent({ companyId: ctx.companyId, filialId: client.filialId ? String(client.filialId) : null, event: VISITS_EVENT, payload: { clientId: String(client._id) } })
    return { latitude: localizacao.latitude, longitude: localizacao.longitude, origem: localizacao.origem, atualizadoEm: now.toISOString() }
}

/** Localização e ciclo de visita do cliente para a ficha (issue #51). */
export async function clientVisitSummary(ctx: CompanyContext, clientId: string, now: Date = new Date()): Promise<ClientVisitSummaryDto> {
    await dbConnect()
    const [client, settings] = await Promise.all([findScopedClient(ctx, clientId), getVisitSettings(ctx.companyId)])
    const loc = client.localizacao
    return {
        visitasAtivo: settings.ativo,
        localizacao: loc ? { latitude: loc.latitude, longitude: loc.longitude, origem: loc.origem as "checkin" | "manual", atualizadoEm: new Date(loc.atualizadoEm).toISOString() } : null,
        ciclo: settings.ativo ? visitCycleBadge(client.ultimaVisitaEm, client.importancia?.nivel, settings.ciclo, now) : null,
    }
}
