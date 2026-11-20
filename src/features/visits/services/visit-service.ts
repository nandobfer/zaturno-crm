import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Proposal } from "@/lib/db/models/Proposal"
import { Visit, type IVisit } from "@/lib/db/models/Visit"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { brasiliaDayEnd, brasiliaDayStart } from "@/features/offers/constants"
import type { VisitQuery } from "../schemas"
import type { CurrentVisitResponse, VisitDto, VisitListResponse, VisitProposalOptionDto } from "../types"
import { canSeeTeamVisits, visitItemFilter, visitVisibilityFilter } from "./visit-access"
import { visitDtos } from "./visit-dto"

/**
 * Leitura das visitas (issue #51): tela Visitas (Minha / Da equipe, período, resultado, status, vendedor),
 * histórico na ficha (`clientId`: todas as visitas do cliente que a pessoa vê), detalhe e a visita em
 * andamento de quem está logado. Desligar Visitas não esconde o que já foi registrado.
 */

type Filter = Record<string, unknown>

export const visitNotFound = () => new DomainError(404, "Visita não encontrada")

/** Filtro por id gravado ou pelo id gerado no aparelho (`aliasId`). */
export const visitIdFilter = (id: string): Filter => (Types.ObjectId.isValid(id) ? { $or: [{ _id: new Types.ObjectId(id) }, { aliasId: id }] } : { aliasId: id })

export async function listVisits(ctx: CompanyContext, query: VisitQuery): Promise<VisitListResponse> {
    await dbConnect()
    const podeVerEquipe = await canSeeTeamVisits(ctx)
    const visibility = query.clientId ? await visitItemFilter(ctx) : await visitVisibilityFilter(ctx, query.visao, query.visao === "equipe" ? (query.vendedor ?? []) : [])
    const and: Filter[] = [visibility, { status: { $ne: "cancelada" } }]
    if (query.clientId) and.push({ clientId: new Types.ObjectId(query.clientId) })
    if (query.de) and.push({ data: { $gte: query.de } })
    if (query.ate) and.push({ data: { $lte: query.ate } })
    if (query.status?.length) and.push({ status: { $in: query.status } })
    if (query.resultado?.length) and.push({ "checkout.resultado": { $in: query.resultado } })
    const filter = { $and: and }
    const [rows, total] = await Promise.all([
        Visit.find(filter).sort({ data: -1, "checkin.em": -1, planejadaInicio: -1, _id: -1 }).skip(query.offset).limit(query.limit).lean() as Promise<IVisit[]>,
        Visit.countDocuments(filter),
    ])
    const end = query.offset + rows.length
    return { items: await visitDtos(ctx.companyId, rows), total, nextOffset: end < total ? end : null, visao: query.clientId ? "minha" : query.visao, podeVerEquipe }
}

/** Uma visita que a pessoa vê (próprias ou, com a equipe, as do escopo). */
export async function findVisibleVisit(ctx: CompanyContext, id: string): Promise<IVisit> {
    await dbConnect()
    const item = (await Visit.findOne({ $and: [await visitItemFilter(ctx), visitIdFilter(id)] }).lean()) as IVisit | null
    if (!item) throw visitNotFound()
    return item
}

export async function getVisit(ctx: CompanyContext, id: string): Promise<VisitDto> {
    const item = await findVisibleVisit(ctx, id)
    return (await visitDtos(ctx.companyId, [item], { withPhotos: true }))[0]!
}

/** Visita em andamento de quem está logado (`subjectId`): destaque do Meu dia e "uma visita aberta por vez". */
export async function getCurrentVisit(ctx: CompanyContext): Promise<CurrentVisitResponse> {
    await dbConnect()
    const item = (await Visit.findOne({ companyId: new Types.ObjectId(ctx.companyId), vendedorId: new Types.ObjectId(ctx.auth.subjectId), status: "em_andamento" }).lean()) as IVisit | null
    return { visit: item ? ((await visitDtos(ctx.companyId, [item]))[0] ?? null) : null }
}

/** Propostas do cliente criadas desde o check-in (resultado Proposta). */
export async function visitProposalOptions(ctx: CompanyContext, id: string): Promise<VisitProposalOptionDto[]> {
    const visit = await findVisibleVisit(ctx, id)
    if (!visit.checkin) return []
    const rows = await Proposal.find({ companyId: visit.companyId, clientId: visit.clientId, createdAt: { $gte: visit.checkin.em, $lte: brasiliaDayEnd(visit.data) } })
        .sort({ createdAt: -1 })
        .select("numero versao createdAt")
        .limit(20)
        .lean()
    return rows.map((row) => ({ id: String(row._id), numero: row.versao > 1 ? `${row.numero} v${row.versao}` : row.numero, criadaEm: new Date(row.createdAt ?? visit.checkin!.em).toISOString() }))
}

/** Dias que um registro feito sem internet pode esperar no aparelho até ser enviado (ex.: sem sinal no fim de semana). */
export const OFFLINE_MAX_DAYS = 30

/**
 * Limite do horário informado pelo aparelho: início do dia anterior; registro feito sem internet (`offline`)
 * aceita até `OFFLINE_MAX_DAYS` dias.
 */
export const earliestDeviceInstant = (today: string, offline = false) => new Date(brasiliaDayStart(today).getTime() - (offline ? OFFLINE_MAX_DAYS : 1) * 24 * 60 * 60 * 1000)
