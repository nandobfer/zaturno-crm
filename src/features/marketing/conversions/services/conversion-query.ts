import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Appointment } from "@/lib/db/models/Appointment"
import type { ILead } from "@/lib/db/models/Lead"
import { MarketingConversion, type IMarketingConversion } from "@/lib/db/models/MarketingConversion"
import { MarketingConversionAttempt, type IMarketingConversionAttempt } from "@/lib/db/models/MarketingConversionAttempt"
import { MarketingConversionDelivery, type IMarketingConversionDelivery } from "@/lib/db/models/MarketingConversionDelivery"
import { MarketingConversionRevision, type IMarketingConversionRevision } from "@/lib/db/models/MarketingConversionRevision"
import { MarketingInteraction, type IMarketingInteraction } from "@/lib/db/models/MarketingInteraction"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { agendaItemFilter } from "@/features/agenda/services/agenda-access"
import { findScopedLead } from "@/features/funnel/services/lead-access"
import { ORIGIN_LABELS } from "../../constants"
import { assertMarketing } from "../../services/access"
import { visibleInteractions } from "../../services/journey-query"
import { ATTEMPT_PATHS, CONVERSION_PATHS, getRetentionPolicy } from "../../services/policy-service"
import { googleDeliveriesOf } from "../../google-ads/services/delivery-service"
import { activeConditions, isExpired, type RetentionPolicy } from "../../utils/expiration"
import { IMPEDIMENT_LABELS, type DeliveryStatus, type Impediment } from "../constants"
import { destinationKey, LOCAL_DESTINATION } from "../destination-contract"
import { guided } from "../destinations/meta-whatsapp/guidance"
import type { ConversionDestinationDto } from "../destinations/meta-whatsapp/types"
import type { ConversionAttemptDto, ConversionDetailDto, ConversionDto, ConversionListDto, ConversionRevisionDto } from "../types"
import { factOrigin } from "../utils/rule-summary"
import { loadDestinations } from "./conversion-destinations"

/** Histórico de conversões da oportunidade: o que venceu ou perdeu a autorização some aqui, mesmo antes da limpeza. */

const MAX_ATTEMPTS = 50

export interface CommercialAccess {
    /** Valores só para quem alcança as cotações deste lead. */
    valores: boolean
    /** Compromissos que a pessoa vê na Agenda; `null` = não usa a Agenda (`agenda.own`, como nas rotas dela). */
    agenda: Record<string, unknown> | null
}

export async function openLead(ctx: CompanyContext, leadId: string): Promise<{ lead: ILead; access: CommercialAccess }> {
    assertMarketing(ctx, "marketing.view")
    await dbConnect()
    const lead = await findScopedLead(ctx, leadId)
    const valores =
        ctx.can("quotes.view") &&
        (await findScopedLead(ctx, leadId, "quotes.view").then(
            () => true,
            (error: unknown) => {
                if (error instanceof DomainError && error.status === 404) return false
                throw error
            },
        ))
    const agenda = ctx.can("agenda.own") ? await agendaItemFilter(ctx) : null
    return { lead, access: { valores, agenda } }
}

export const impedimentDtos = (codes: readonly Impediment[]) => codes.map((codigo) => ({ codigo, texto: IMPEDIMENT_LABELS[codigo] }))
export const money = (source: { valor: number | null; moeda: string | null }, { valores }: CommercialAccess) => (valores ? { valor: source.valor, moeda: source.moeda } : {})

const UNSENT: readonly DeliveryStatus[] = ["pendente", "aguardando", "simulado"]

/** A autorização usada ainda vale? */
const authorized = (doc: IMarketingConversion, policy: RetentionPolicy, now: Date) =>
    doc.autorizacoes.filter((item) => !isExpired(policy, "validadeAutorizacao", { marco: item.manifestadaEm, venceEm: item.validaAte, versao: item.politicaVersao }, now))

function toDto(doc: IMarketingConversion, access: CommercialAccess, policy: RetentionPolicy, now: Date, destinos: ConversionDestinationDto[] = []): ConversionDto {
    const lapsed = doc.vigente && authorized(doc, policy, now).length < doc.autorizacoes.length
    const impedimentos: Impediment[] = lapsed ? [...new Set<Impediment>([...doc.impedimentos, "autorizacao_expirada"])] : doc.impedimentos
    return {
        id: String(doc._id),
        eventos: doc.eventos.map(({ nome, versao }) => ({ nome, versao })),
        acontecimento: doc.acontecimento,
        origemFato: factOrigin(doc.acontecimento, doc.caminho),
        ocorridaEm: doc.ocorridaEm.toISOString(),
        previstaPara: doc.previstaPara?.toISOString() ?? null,
        ...money(doc, access),
        situacao: lapsed ? "bloqueado" : doc.situacao,
        impedimentos: impedimentDtos(impedimentos),
        revisao: doc.revisao,
        // Autorização vencida: o que ainda não saiu já não pode sair, mesmo antes da próxima avaliação.
        destinos: lapsed ? destinos.map((item) => (UNSENT.includes(item.situacao) ? { ...item, situacao: "bloqueado", impedimentos: guided(["autorizacao_expirada"]) } : item)) : destinos,
    }
}

/** Conversão de compromisso só aparece para quem vê o compromisso na Agenda: a data dela já revelaria que ele existe. */
async function visibleConversions(ctx: CompanyContext, lead: Pick<ILead, "_id">, { agenda }: CommercialAccess, policy: RetentionPolicy, now: Date) {
    const own = { companyId: new Types.ObjectId(ctx.companyId), leadId: lead._id, consolidadaEm: null }
    const linked = agenda ? await MarketingConversion.distinct("appointmentId", { ...own, appointmentId: { $ne: null } }) : []
    const allowed = agenda && linked.length > 0 ? await Appointment.distinct("_id", { $and: [agenda, { companyId: own.companyId, _id: { $in: linked } }] }) : []
    return { ...own, $and: [...activeConditions(policy, "retencaoJornada", CONVERSION_PATHS, now), { $or: [{ appointmentId: null }, { appointmentId: { $in: allowed } }] }] }
}

export async function listLeadConversions(ctx: CompanyContext, leadId: string, { page, limit }: { page: number; limit: number }, now = new Date()): Promise<ConversionListDto> {
    const { lead, access } = await openLead(ctx, leadId)
    const policy = await getRetentionPolicy()
    const where = await visibleConversions(ctx, lead, access, policy, now)
    const [docs, total] = await Promise.all([
        MarketingConversion.find(where).sort({ ocorridaEm: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean() as Promise<IMarketingConversion[]>,
        MarketingConversion.countDocuments(where),
    ])
    const destinos = await loadDestinations(docs)
    return { itens: docs.map((doc) => toDto(doc, access, policy, now, destinos.get(String(doc._id)))), page, limit, total }
}

export const interactionLabel = ({ classificacao, campanha }: Pick<IMarketingInteraction, "classificacao" | "campanha">) => `${ORIGIN_LABELS[classificacao]}${campanha?.nome ? ` · ${campanha.nome}` : ""}`

async function advertisingOrigin(doc: IMarketingConversion, policy: RetentionPolicy, now: Date): Promise<string | null> {
    if (!doc.interacaoId || !authorized(doc, policy, now).some((item) => item.finalidade === "atribuicao")) return null
    const interaction = (await MarketingInteraction.findOne({ _id: doc.interacaoId, companyId: doc.companyId, $and: visibleInteractions(policy, now) }).lean()) as IMarketingInteraction | null
    return interaction ? interactionLabel(interaction) : null
}

const revisionDto = (doc: IMarketingConversionRevision, access: CommercialAccess): ConversionRevisionDto => ({
    numero: doc.numero,
    tipo: doc.tipo,
    motivo: doc.motivo,
    ocorridaEm: doc.ocorridaEm.toISOString(),
    registradaEm: doc.registradaEm.toISOString(),
    ...money(doc, access),
    ajusteExterno: doc.ajusteExterno,
})

const attemptDto = (doc: IMarketingConversionAttempt): ConversionAttemptDto => ({ numero: doc.numero, revisao: doc.revisao, resultado: doc.resultado, em: doc.em.toISOString(), processamentoId: String(doc.deliveryId) })

export async function findVisibleConversion(ctx: CompanyContext, leadId: string, conversionId: string, now: Date) {
    const { lead, access } = await openLead(ctx, leadId)
    const notFound = () => new DomainError(404, "Conversão não encontrada")
    if (!Types.ObjectId.isValid(conversionId)) throw notFound()
    const policy = await getRetentionPolicy()
    const doc = (await MarketingConversion.findOne({ ...(await visibleConversions(ctx, lead, access, policy, now)), _id: new Types.ObjectId(conversionId) }).lean()) as IMarketingConversion | null
    if (!doc) throw notFound()
    return { lead, access, policy, conversion: doc }
}

export async function getLeadConversion(ctx: CompanyContext, leadId: string, conversionId: string, now = new Date()): Promise<ConversionDetailDto> {
    const { access, policy, conversion: doc } = await findVisibleConversion(ctx, leadId, conversionId, now)
    const own = { companyId: doc.companyId, conversionId: doc._id }
    const googleIds = await MarketingConversionDelivery.distinct("_id", { ...own, "google.acaoId": { $type: "string" } })
    const canManage = ctx.can("marketing.manage_sends") && (await findScopedLead(ctx, leadId, "marketing.manage_sends").then(() => true, () => false))
    const [revisoes, tentativas, delivery, origemPublicitaria, destinos, google] = await Promise.all([
        MarketingConversionRevision.find(own).sort({ numero: -1 }).lean() as Promise<IMarketingConversionRevision[]>,
        MarketingConversionAttempt.find({ ...own, deliveryId: { $nin: googleIds }, $and: activeConditions(policy, "retencaoEvidencias", ATTEMPT_PATHS, now) }).sort({ em: -1, _id: -1 }).limit(MAX_ATTEMPTS).lean() as Promise<IMarketingConversionAttempt[]>,
        MarketingConversionDelivery.findOne({ ...own, destino: destinationKey(LOCAL_DESTINATION), revisao: doc.revisao, "marketing.estado": "pendente" }).lean() as Promise<IMarketingConversionDelivery | null>,
        advertisingOrigin(doc, policy, now),
        loadDestinations([doc]),
        googleDeliveriesOf(ctx, doc, policy, now, canManage),
    ])
    return {
        ...toDto(doc, access, policy, now, destinos.get(String(doc._id))),
        origemPublicitaria,
        revisoes: revisoes.map((item) => revisionDto(item, access)),
        tentativas: tentativas.map(attemptDto),
        proximaTentativaEm: delivery?.marketing.proximaEm.toISOString() ?? null,
        google,
    }
}
