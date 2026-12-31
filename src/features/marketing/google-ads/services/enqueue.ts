import type { ClientSession, Types } from "mongoose"
import { MarketingConversionDelivery, type IGoogleDelivery } from "@/lib/db/models/MarketingConversionDelivery"
import { MarketingGoogleMapping, type IMarketingGoogleMapping } from "@/lib/db/models/MarketingGoogleMapping"
import { destinationKey, type DestinationRef } from "../../conversions/destination-contract"
import { newMarker } from "../../conversions/marker"
import { GOOGLE_ADS_CHANNEL } from "../constants"
import { periodAt } from "../resolve"

/** Destino lógico: sem a conexão, para reconectar não contar o mesmo marco outra vez. */
export const googleDestination = (contaId: string, acaoId: string): DestinationRef => ({ canal: GOOGLE_ADS_CHANNEL, conexaoId: null, contaId, acaoId })

export const newGoogleState = (contaId: string, acaoId: string, extra: Partial<IGoogleDelivery> = {}): IGoogleDelivery => ({
    contaId,
    acaoId,
    mapeamentoId: null,
    configuracao: null,
    requestId: null,
    posicao: null,
    motivo: null,
    avisos: [],
    falhas: 0,
    loteMaximo: null,
    ultimaEm: null,
    tentativaEm: null,
    solicitadoPor: null,
    ...extra,
})

export interface RegisteredFact {
    companyId: Types.ObjectId
    conversionId: Types.ObjectId
    revisao: number
    eventoIds: readonly Types.ObjectId[]
    ocorridaEm: Date
}

/**
 * Uma entrega por ação ligada ao evento quando o fato aconteceu, na mesma transação do registro. Sem vínculo em vigor
 * naquele instante não há entrega: conectar ou ativar depois nunca alcança o histórico.
 */
export async function enqueueGoogleDeliveries({ companyId, conversionId, revisao, eventoIds, ocorridaEm }: RegisteredFact, now: Date, session?: ClientSession): Promise<void> {
    const events = new Set(eventoIds.map(String))
    const mappings = (await MarketingGoogleMapping.find({ companyId, "vigencias.eventoId": { $in: [...eventoIds] } }, "vigencias", { session }).lean()) as Array<Pick<IMarketingGoogleMapping, "_id" | "vigencias">>
    const targets = new Map<string, { contaId: string; acaoId: string; transmite: boolean }>()
    for (const mapping of mappings) {
        const period = periodAt(mapping, ocorridaEm)
        if (!period?.ativo || !events.has(String(period.eventoId))) continue
        const key = `${period.contaId}:${period.acaoId}`
        targets.set(key, { contaId: period.contaId, acaoId: period.acaoId, transmite: period.modo === "transmissao" || (targets.get(key)?.transmite ?? false) })
    }
    if (targets.size === 0) return
    await MarketingConversionDelivery.create(
        [...targets.values()].map(({ contaId, acaoId, transmite }) => ({
            companyId,
            conversionId,
            revisao,
            destino: destinationKey(googleDestination(contaId, acaoId)),
            modo: transmite ? "transmissao" : "simulacao",
            situacao: "pendente",
            impedimentos: [],
            criadaEm: now,
            concluidaEm: null,
            marketing: newMarker(now),
            google: newGoogleState(contaId, acaoId),
        })),
        { session, ordered: true },
    )
}
