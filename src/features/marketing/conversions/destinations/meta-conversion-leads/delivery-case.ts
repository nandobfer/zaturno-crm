import { Lead, type ILead } from "@/lib/db/models/Lead"
import { MarketingConversion, type IMarketingConversion } from "@/lib/db/models/MarketingConversion"
import type { IMarketingConversionDelivery as Delivery } from "@/lib/db/models/MarketingConversionDelivery"
import { MarketingMetaConversionLeadsConnection as Connections, type LeadConnection } from "@/lib/db/models/MarketingMetaConversionLeadsConnection"
import { MarketingEventDefinition } from "@/lib/db/models/MarketingEventDefinition"
import { activeConditions } from "../../../utils/expiration"
import { CONVERSION_PATHS } from "../../../services/policy-service"
import { destinationKey, type DestinationCapabilities } from "../../destination-contract"
import { evaluateForDestination, envelopeOf, type DeliveryContext } from "../../services/delivery-request"
import { resolveIdentity, type Identity } from "./identity-resolver"
import { destination, stageIndex } from "./mapping"
import { sequence } from "./sequence"
import type { Impediment } from "../../constants"

export const capabilities: DestinationCapabilities = { prazoDias: 7, sinaisMinimos: [], ajustes: ["nenhum"] }
export async function loadStage(row: Delivery, context: DeliveryContext) {
    const { companyId, conversionId, revisao, formularioMeta: stage } = row
    const { now, policy, session } = context
    if (!stage) return null
    const conversion = await MarketingConversion.findOne(
        { _id: conversionId, companyId, revisao, vigente: true, consolidadaEm: null, $and: activeConditions(policy, "retencaoJornada", CONVERSION_PATHS, now) },
        null,
        { session },
    ).lean<IMarketingConversion>()
    if (!conversion) return null
    const lead = await Lead.findOne({ companyId, _id: conversion.leadId }, null, { session }).lean<ILead>()
    const connection = await Connections.findOne({ companyId, _id: row.conexaoId }, null, { session }).select("+credencial").lean<LeadConnection>()
    if (!connection) return null
    const mapped = connection.etapas[stage.ordem]
    const eventos = conversion.eventos.filter((e) => String(e.definitionId) === mapped?.eventoId)
    const evaluation = await evaluateForDestination({ ...conversion, eventos }, lead, { capacidades: capabilities }, context)
    const destino = destination(connection, stage.etapa)
    const impedimentos: Impediment[] = [...evaluation.avaliacao.impedimentos]
    if (connection.atencao || (connection.modo === "pausado" && row.modo !== "validacao_externa")) impedimentos.push("formulario_configuracao")
    if (
        !mapped ||
        mapped.nome !== stage.etapa ||
        stage.configuracao !== connection.configuracao ||
        stageIndex(connection, conversion) !== stage.ordem ||
        destinationKey(destino) !== row.destino ||
        !(await MarketingEventDefinition.exists({ companyId, _id: mapped.eventoId, ativo: true, referencia: mapped.referencia, acontecimento: mapped.acontecimento }).session(
            session ?? null,
        ))
    )
        impedimentos.push("formulario_configuracao")
    if (
        row.modo === "transmissao" &&
        (connection.modo !== "transmissao" ||
            !connection.ativadaEm ||
            conversion.ocorridaEm < connection.ativadaEm ||
            !connection.verificacao?.ok ||
            connection.teste?.resultado !== "recebido")
    )
        impedimentos.push("vinculo_pausado")
    let identity: Identity | null = null
    if (evaluation.signals.origemPendente && !impedimentos.includes("formulario_configuracao")) impedimentos.unshift("estagio_anterior")
    else if (lead && !impedimentos.length && !evaluation.avaliacao.prazo.expirado) {
        const resolved = await resolveIdentity(
            lead,
            stage.receiptId,
            connection.formularios,
            conversion.ocorridaEm,
            stage.ordem === 0,
            row.modo === "transmissao",
            evaluation,
            context,
        )
        if ("reason" in resolved) impedimentos.push(resolved.reason)
        else {
            identity = resolved
            const reason = await sequence(row, conversion, session)
            if (reason) impedimentos.push(reason)
        }
    }
    const envelope = envelopeOf(conversion, { destino }, evaluation)
    envelope.origem.interacaoId = identity ? String(identity.interactionId) : null
    const avaliacao = { ...evaluation.avaliacao, impedimentos: [...new Set(impedimentos)], elegivel: !!identity && !impedimentos.length }
    return { connection, lead, conversion, evaluation, identity, snapshot: { envelope, avaliacao } }
}
export type StageCase = NonNullable<Awaited<ReturnType<typeof loadStage>>>
