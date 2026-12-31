import type { ClientSession, Types } from "mongoose"
import { Contact } from "@/lib/db/models/Contact"
import { Lead, type ILead } from "@/lib/db/models/Lead"
import type { IMarketingConsent } from "@/lib/db/models/MarketingConsent"
import { MarketingConversion, type IMarketingConversion } from "@/lib/db/models/MarketingConversion"
import { MarketingConversionDelivery, type IMarketingConversionDelivery } from "@/lib/db/models/MarketingConversionDelivery"
import { MarketingGoogleConnection, type IGoogleAction, type IMarketingGoogleConnection } from "@/lib/db/models/MarketingGoogleConnection"
import { MarketingGoogleMapping, type IGoogleMappingPeriod, type IMarketingGoogleMapping } from "@/lib/db/models/MarketingGoogleMapping"
import type { RetentionPolicy } from "../../utils/expiration"
import type { Impediment } from "../../conversions/constants"
import type { DestinationCapabilities, DestinationConnector } from "../../conversions/destination-contract"
import type { MarketingAvailability } from "../../conversions/services/availability"
import { envelopeOf, evaluateForDestination } from "../../conversions/services/delivery-request"
import { GOOGLE_PROCESSING, TRANSMITTED_STATUSES, type SendWarning } from "../constants"
import { buildEvent, hashPhone, type GoogleDestination, type GoogleEvent } from "../payload"
import { acceptsContact, chooseSignals, periodAt, resolveOrigin, type ActivePeriod } from "../resolve"
import { googleDestination } from "./enqueue"
import { loadAuthorizedVisits } from "./signals"

/**
 * Avaliação de uma entrega diante do Google (ZC-98). Relê tudo do banco e serve aos três modos; na transmissão roda de
 * novo dentro da transação que reserva o envio.
 */
export const GOOGLE_CAPABILITIES: DestinationCapabilities = { prazoDias: null, sinaisMinimos: ["contato"], ajustes: ["nenhum", "substituicao"] }

export interface GoogleContext {
    availability: MarketingAvailability
    policy: RetentionPolicy
    now: Date
    /** Quem ativou o vínculo ainda pode ativá-lo? */
    authority: (companyId: Types.ObjectId, userId: string | null) => Promise<boolean>
    /** Quem pediu a validação avulsa ainda alcança este envio? */
    requester: (delivery: Pick<IMarketingConversionDelivery, "_id" | "companyId" | "google">) => Promise<boolean>
    session?: ClientSession
}

export interface ReadyDelivery {
    tipo: "pronto"
    mapping: IMarketingGoogleMapping
    configuracao: number
    conexaoId: Types.ObjectId
    destino: GoogleDestination
    evento: GoogleEvent
    autorizacoes: IMarketingConsent[]
    avisos: SendWarning[]
}

export type GoogleEvaluation = { tipo: "substituido" } | { tipo: "aguardar"; ate: Date; motivo: "clique_recente" | null } | { tipo: "impedido"; impedimentos: Impediment[]; mapping: IMarketingGoogleMapping | null } | ReadyDelivery

export interface GoogleEvaluated {
    resultado: GoogleEvaluation
    conversion: IMarketingConversion | null
    lead: ILead | null
}

type Delivery = Pick<IMarketingConversionDelivery, "_id" | "companyId" | "conversionId" | "revisao" | "modo" | "destino"> & { google?: IMarketingConversionDelivery["google"] }

/** Envio anterior do mesmo marco à mesma ação: o que ainda não tem resultado espera; o que pode duplicar impede. */
async function earlierTransmission(delivery: Delivery, session?: ClientSession): Promise<"aguardar" | Impediment | null> {
    const { companyId, conversionId, destino } = delivery
    const absorbed = await MarketingConversion.distinct("_id", { companyId, consolidadaEm: conversionId }, { session })
    const sent = (await MarketingConversionDelivery.find(
        { companyId, conversionId: { $in: [conversionId, ...absorbed] }, destino, modo: "transmissao", _id: { $ne: delivery._id }, situacao: { $in: [...TRANSMITTED_STATUSES] } },
        "conversionId situacao",
        { session },
    ).lean()) as Array<Pick<IMarketingConversionDelivery, "conversionId" | "situacao">>
    // Outra ocorrência tem outra identidade no Google: enviar as duas contaria o marco duas vezes.
    if (sent.some((item) => String(item.conversionId) !== String(conversionId))) return "enviada_por_unificada"
    if (sent.some((item) => item.situacao === "incerto")) return "envio_incerto"
    return sent.some((item) => item.situacao === "enviado" || item.situacao === "aceito" || item.situacao === "processando") ? "aguardar" : null
}

/** Vínculos candidatos por evento da ocorrência: os da época do fato ou, na validação avulsa, o confirmado, enquanto não mudar. */
async function candidates(delivery: Delivery, conversion: IMarketingConversion, session?: ClientSession): Promise<ActivePeriod<IMarketingGoogleMapping>[]> {
    const { companyId } = delivery
    if (delivery.modo === "validacao_externa") {
        const mapping = delivery.google?.mapeamentoId ? ((await MarketingGoogleMapping.findOne({ _id: delivery.google.mapeamentoId, companyId }, null, { session }).lean()) as IMarketingGoogleMapping | null) : null
        const periodo = mapping?.vigencias.at(-1)
        return mapping && periodo && periodo.configuracao === delivery.google?.configuracao ? [{ mapping, periodo }] : []
    }
    const mappings = (await MarketingGoogleMapping.find({ companyId, "vigencias.eventoId": { $in: conversion.eventos.map((event) => event.definitionId) } }, null, { session }).lean()) as IMarketingGoogleMapping[]
    return mappings.flatMap((mapping) => {
        const periodo = periodAt(mapping, conversion.ocorridaEm)
        return periodo?.ativo ? [{ mapping, periodo }] : []
    })
}

interface Target {
    connection: IMarketingGoogleConnection
    action: IGoogleAction
}

async function targetOf(companyId: Types.ObjectId, { conexaoId, contaId, acaoId }: Pick<IGoogleMappingPeriod, "conexaoId" | "contaId" | "acaoId">, session?: ClientSession): Promise<Target | null> {
    const connection = (await MarketingGoogleConnection.findOne({ _id: conexaoId, companyId, situacao: "ativa" }, null, { session }).lean()) as IMarketingGoogleConnection | null
    const action = connection?.acoes.find((item) => item.contaId === contaId && item.acaoId === acaoId)
    return connection && action ? { connection, action } : null
}

export async function evaluateGoogle(delivery: Delivery, context: GoogleContext): Promise<GoogleEvaluated> {
    const { policy, now, session } = context
    const { companyId, modo } = delivery
    const conversion = (await MarketingConversion.findOne({ _id: delivery.conversionId, companyId, revisao: delivery.revisao, vigente: true }, null, { session }).lean()) as IMarketingConversion | null
    if (!conversion || !delivery.google) return { resultado: { tipo: "substituido" }, conversion: null, lead: null }
    const lead = (await Lead.findOne({ _id: conversion.leadId, companyId }, null, { session }).lean()) as ILead | null
    const done = (resultado: GoogleEvaluation): GoogleEvaluated => ({ resultado, conversion, lead })
    const blocked = (impedimentos: Impediment[], mapping: IMarketingGoogleMapping | null = null) => done({ tipo: "impedido", impedimentos, mapping })
    const { contaId, acaoId } = delivery.google

    if (modo === "transmissao") {
        const earlier = await earlierTransmission(delivery, session)
        if (earlier === "aguardar") return done({ tipo: "aguardar", ate: new Date(now.getTime() + GOOGLE_PROCESSING.primeiraConsultaMs), motivo: null })
        if (earlier) return blocked([earlier])
    }

    const active = await candidates(delivery, conversion, session)
    let refusal: Impediment[] = active.length > 0 ? ["origem_fora_do_vinculo"] : ["vinculo_alterado"]
    for (const event of conversion.eventos) {
        const own = active.filter(({ periodo }) => String(periodo.eventoId) === String(event.definitionId))
        if (!own.some(({ periodo }) => periodo.contaId === contaId && periodo.acaoId === acaoId)) continue
        // A regra geral aceita qualquer evento do marco; aqui vale só o que foi ligado a esta ação.
        const destino = googleDestination(contaId, acaoId)
        const evaluation = await evaluateForDestination({ ...conversion, eventos: [event] }, lead, { capacidades: GOOGLE_CAPABILITIES }, context)
        const { signals, avaliacao } = evaluation
        if (signals.origemPendente) return done({ tipo: "aguardar", ate: new Date(now.getTime() + 60_000), motivo: null })
        if (!avaliacao.elegivel || !signals.contactId || !lead) {
            refusal = avaliacao.impedimentos.length > 0 ? avaliacao.impedimentos : ["contato_nao_identificado"]
            continue
        }
        const visits = await loadAuthorizedVisits({ companyId, leadId: lead._id, contactId: signals.contactId, consents: signals.consents, ocorridaEm: conversion.ocorridaEm }, policy, now, session)
        const origin = resolveOrigin(own, visits)
        if (origin.tipo === "impedido") {
            refusal = [origin.impedimento]
            continue
        }
        const chosen = origin.itens.find(({ periodo }) => periodo.contaId === contaId && periodo.acaoId === acaoId)
        if (!chosen) {
            refusal = ["origem_fora_do_vinculo"]
            continue
        }
        const { mapping, periodo } = chosen
        if (modo === "transmissao") {
            if (mapping.configuracao !== periodo.configuracao) return blocked(["vinculo_alterado"], mapping)
            if (mapping.pausado || mapping.modo !== "transmissao") return blocked(["envio_pausado"], mapping)
            if (!(await context.authority(companyId, mapping.ativadoPor))) return blocked(["autoridade_ausente"], mapping)
        }
        if (modo === "validacao_externa" && !(await context.requester(delivery))) return blocked(["autoridade_ausente"], mapping)
        const target = await targetOf(companyId, periodo, session)
        if (!target) return blocked(["conexao_indisponivel"], mapping)

        const contact = (await Contact.findOne({ _id: signals.contactId, companyId }, "celular whatsappValido", { session }).lean()) as { celular?: string | null; whatsappValido?: boolean } | null
        // O ECL do vínculo só vale enquanto a conta dona da ação aceitar os dados do contato.
        const aceitaContato = acceptsContact(target.connection, contaId)
        const input = { periodo: { ...periodo, ecl: periodo.ecl && aceitaContato }, visits, janelaDias: target.action.janelaDias, umaPorClique: target.action.umaPorClique, temTelefone: Boolean(contact?.celular), ocorridaEm: conversion.ocorridaEm }
        const choice = chooseSignals({ ...input, now })
        if (choice.tipo === "impedido") {
            const missesTerms = periodo.ecl && !aceitaContato && chooseSignals({ ...input, periodo, now }).tipo !== "impedido"
            return blocked([missesTerms ? "termos_pendentes" : choice.impedimento], mapping)
        }
        if (choice.tipo === "aguardar" && modo === "transmissao") return done({ tipo: "aguardar", ate: choice.ate, motivo: "clique_recente" })
        const signalsToSend = choice.tipo === "aguardar" ? chooseSignals({ ...input, now: choice.ate }) : choice
        if (signalsToSend.tipo !== "pronto") return blocked(["sinais_insuficientes"], mapping)
        const { clique, comContato } = signalsToSend
        const connector: Pick<DestinationConnector, "destino"> = { destino: { ...destino, conexaoId: String(target.connection._id) } }
        const autorizacoes = new Map([...evaluation.autorizacoes, ...visits.flatMap((visit) => visit.autorizacoes)].map((record) => [String(record._id), record]))
        return done({
            tipo: "pronto",
            mapping,
            configuracao: periodo.configuracao,
            conexaoId: target.connection._id,
            // O caminho de acesso é o de agora: reconectar pode mudar a gerenciadora de entrada.
            destino: { loginId: target.action.loginId, contaId, acaoId },
            evento: buildEvent(envelopeOf(conversion, connector, evaluation), { contaId, acaoId }, { clique, telefoneHash: comContato && contact?.celular ? hashPhone(contact.celular, contact.whatsappValido ?? false) : null }),
            autorizacoes: [...autorizacoes.values()],
            avisos: clique ? ["horario_do_clique"] : [],
        })
    }
    return blocked(refusal)
}
