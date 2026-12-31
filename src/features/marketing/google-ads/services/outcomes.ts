import type { ClientSession, Types } from "mongoose"
import { Lead, type ILead } from "@/lib/db/models/Lead"
import { MarketingConversion } from "@/lib/db/models/MarketingConversion"
import { MarketingConversionDelivery, type IGoogleDelivery, type IMarketingConversionDelivery } from "@/lib/db/models/MarketingConversionDelivery"
import { MarketingGoogleMapping } from "@/lib/db/models/MarketingGoogleMapping"
import { observeGoogleAttempt, observeGoogleFact, type GoogleResult } from "@/lib/analytics/metrics"
import { loggerFor } from "@/lib/logger"
import type { DeliveryStatus, Impediment } from "../../conversions/constants"
import { recordAttempt } from "../../conversions/services/conversion-simulator"
import { publishLeadOrigin } from "../../services/events"
import type { RetentionPolicy } from "../../utils/expiration"
import { GOOGLE_PROCESSING, MAPPING_PROBLEMS, SEND_REASONS, type MappingProblem, type SendReason, type SendWarning } from "../constants"
import { jitter } from "./quota"

/** Gravação dos resultados das entregas do Google (ZC-98): situação, tentativa e métrica, no mesmo lugar para todos os caminhos. */

const MEASURED: Partial<Record<DeliveryStatus, GoogleResult>> = {
    simulado: "simulado",
    validado: "validado",
    processado: "processado",
    processado_avisos: "processado_avisos",
    bloqueado: "bloqueado",
    expirado: "expirado",
    incerto: "incerto",
    falha: "falha",
}

export interface Settlement {
    situacao: DeliveryStatus
    impedimentos?: Impediment[]
    motivo?: SendReason | null
    avisos?: SendWarning[]
    /** Volta à fila nesta data. */
    proximaEm?: Date
    google?: Partial<IGoogleDelivery>
}

const release = { "marketing.token": null, "marketing.reservadaAte": null }

/**
 * Grava o resultado se a entrega ainda estiver como `held` descreve (reserva própria ou lote que a levou). Devolve `false`
 * quando outra execução, a eliminação ou uma correção passou na frente.
 */
export async function settle(delivery: IMarketingConversionDelivery, held: Record<string, unknown>, result: Settlement, policy: RetentionPolicy, now: Date, session?: ClientSession): Promise<boolean> {
    const final = !result.proximaEm
    const google = { motivo: result.motivo ?? null, avisos: result.avisos ?? [], ultimaEm: now, ...result.google }
    const measured = final ? MEASURED[result.situacao] : undefined
    const changed = (await MarketingConversionDelivery.findOneAndUpdate(
        { _id: delivery._id, companyId: delivery.companyId, ...held },
        {
            $set: {
                situacao: result.situacao,
                impedimentos: result.impedimentos ?? [],
                concluidaEm: final ? now : null,
                ...release,
                "marketing.estado": final ? "feito" : "pendente",
                ...(result.proximaEm ? { "marketing.proximaEm": result.proximaEm } : {}),
                ...Object.fromEntries(Object.entries(google).map(([key, value]) => [`google.${key}`, value])),
                ...(measured ? { "google.medida": true } : {}),
            },
            $inc: { "marketing.tentativas": 1 },
        },
        { session, returnDocument: "before" },
    ).lean()) as IMarketingConversionDelivery | null
    if (!changed) return false
    await recordAttempt(changed, result.situacao, policy, now, session, result.motivo)
    if (measured) {
        observeGoogleAttempt(measured)
        // Reprocessar ou consultar de novo não conta outra venda.
        if (!changed.google?.medida) await measureFact(changed, measured)
    }
    return true
}

async function measureFact({ companyId, conversionId }: IMarketingConversionDelivery, result: GoogleResult): Promise<void> {
    const conversion = (await MarketingConversion.findOne({ _id: conversionId, companyId }, "ocorridaEm").lean()) as { ocorridaEm: Date } | null
    if (conversion) observeGoogleFact(result, conversion.ocorridaEm)
}

/** Repetição com espera crescente até o limite de falhas; o que não se resolve sozinho encerra e aguarda uma pessoa. */
export function failure(delivery: Pick<IMarketingConversionDelivery, "google" | "modo">, motivo: SendReason, now: Date, options: { ate?: Date; avisos?: SendWarning[] } = {}): Settlement {
    const quota = motivo === "limite_minuto" || motivo === "limite_diario"
    const falhas = (delivery.google?.falhas ?? 0) + (quota ? 0 : 1)
    const google = { falhas }
    // A validação é avulsa: quem pediu decide se repete.
    if (delivery.modo !== "validacao_externa" && SEND_REASONS[motivo].classe === "nova_tentativa" && falhas < GOOGLE_PROCESSING.maxFalhas) {
        const wait = motivo === "clique_recente" || motivo === "acao_recente" ? GOOGLE_PROCESSING.esperaCliqueMs : Math.min(60_000 * 2 ** (falhas - 1), GOOGLE_PROCESSING.consultaMaximaMs)
        return { situacao: "aguardando", motivo, avisos: options.avisos, proximaEm: options.ate ?? new Date(now.getTime() + jitter(wait)), google }
    }
    const situacao: DeliveryStatus = motivo === "evento_vencido" || motivo === "clique_vencido" ? "expirado" : motivo === "sem_confirmacao" || motivo === "processamento_sem_retorno" ? "incerto" : "falha"
    return { situacao, motivo, avisos: options.avisos, google }
}

const isProblem = (motivo: string): motivo is MappingProblem => (MAPPING_PROBLEMS as readonly string[]).includes(motivo)

/** Problema que só a configuração resolve: aparece no vínculo até ele ser corrigido. */
export async function flagMapping(companyId: Types.ObjectId, mappingId: Types.ObjectId | null | undefined, motivo: string): Promise<void> {
    if (mappingId && isProblem(motivo)) await MarketingGoogleMapping.updateOne({ _id: mappingId, companyId }, { $set: { problema: motivo } })
}

/** Avisa as telas dos leads afetados. Falha no aviso não muda o resultado. */
export async function publishDeliveries(companyId: Types.ObjectId, conversionIds: readonly Types.ObjectId[]): Promise<void> {
    try {
        const leadIds = await MarketingConversion.distinct("leadId", { companyId, _id: { $in: [...conversionIds] } })
        const leads = (await Lead.find({ companyId, _id: { $in: leadIds } }, "_id companyId filialId").lean()) as ILead[]
        for (const lead of leads) await publishLeadOrigin(lead)
    } catch (error) {
        loggerFor({ companyId: String(companyId), module: "marketing" }).warn({ err: error }, "[marketing] Aviso de envio ao Google não publicado")
    }
}
