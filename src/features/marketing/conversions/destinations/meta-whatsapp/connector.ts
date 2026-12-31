import { decryptSecret } from "@/lib/crypto/secretBox"
import type { DeliverySnapshot, DestinationConnector, DestinationOutcome } from "../../destination-contract"
import { checkAdvertiser } from "./advertiser"
import type { MetaEvent } from "./constants"
import { META_CAPABILITIES, metaDestination, type DeliveryCase } from "./delivery-case"
import { standingOf } from "./eligibility"
import { sendMetaEvent } from "./graph-client"
import { interpretSend } from "./outcome"
import { buildMetaEvent, type MetaConversionEvent } from "./payload"

/** Conector da Meta Ads — WhatsApp (ZC-100): simulação e transmissão usam a mesma avaliação e a mesma montagem. */

type MetaMode = "simulacao" | "transmissao"

/** O clique e a credencial não passam pelo contrato: vêm do último caso lido no servidor. */
export interface CaseHolder {
    current: DeliveryCase
}

export function eventOf(item: DeliveryCase, eventoMeta: MetaEvent): MetaConversionEvent {
    const { connection, resolved, snapshot } = item
    if (!connection || !resolved?.ctwaClid) throw new Error("Caso sem vínculo ou clique")
    return buildMetaEvent(snapshot.envelope, { eventoMeta, wabaId: connection.wabaId, ctwaClid: resolved.ctwaClid })
}

function refusal<Mode extends MetaMode>(modo: Mode, avaliacao: DeliverySnapshot["avaliacao"]): DestinationOutcome<Mode> | null {
    const standing = standingOf(avaliacao)
    if (standing === "elegivel") return null
    if (standing === "bloqueado") return { tipo: "concluido", modo, situacao: "bloqueado", impedimentos: avaliacao.impedimentos } as DestinationOutcome<Mode>
    return { tipo: "suspenso", situacao: standing, impedimentos: standing === "expirado" ? ["prazo_vencido"] : avaliacao.impedimentos }
}

export function simulationConnector(holder: CaseHolder, eventoMeta: MetaEvent): DestinationConnector<"simulacao"> {
    return {
        destino: metaDestination(holder.current.connection!, eventoMeta),
        modo: "simulacao",
        capacidades: META_CAPABILITIES,
        processar: async ({ avaliacao }) => {
            const refused = refusal("simulacao", avaliacao)
            if (refused) return refused
            eventOf(holder.current, eventoMeta)
            return { tipo: "concluido", modo: "simulacao", situacao: "simulado", impedimentos: [] }
        },
    }
}

/** Só pode ser chamado com a reserva do envio já gravada (`beginDispatch`). */
export function transmissionConnector(holder: CaseHolder, eventoMeta: MetaEvent, onHttp: (sent: DestinationOutcome<"transmissao">) => void = () => {}, beforeSend: () => Promise<void> = async () => {}): DestinationConnector<"transmissao"> {
    return {
        destino: metaDestination(holder.current.connection!, eventoMeta),
        modo: "transmissao",
        capacidades: META_CAPABILITIES,
        processar: async ({ revalidar }) => {
            const connection = holder.current.connection!
            const anuncioId = holder.current.resolved?.anuncioId ?? null
            let token: string
            try {
                token = decryptSecret(connection.credencial)
            } catch {
                return { tipo: "falha", definitiva: true, motivo: "credencial_invalida" }
            }
            const refusedAdvertiser = await checkAdvertiser(anuncioId, connection.contaAnuncios, token)
            if (refusedAdvertiser) return refusedAdvertiser
            // A revalidação é a última leitura antes do envio; ela recusa outra revisão do vínculo.
            const fresh = await revalidar()
            if (!fresh) return { tipo: "falha", definitiva: true, motivo: "substituida" }
            const refused = refusal("transmissao", fresh.avaliacao)
            if (refused) return refused
            if (holder.current.resolved?.anuncioId !== anuncioId) return { tipo: "concluido", modo: "transmissao", situacao: "bloqueado", impedimentos: ["anunciante_nao_comprovado"] }
            const event = eventOf(holder.current, eventoMeta)
            await beforeSend()
            const outcome = toOutcome(interpretSend(await sendMetaEvent(connection.datasetId, token, event)))
            onHttp(outcome)
            return outcome
        },
    }
}

export function toOutcome(sent: ReturnType<typeof interpretSend>): DestinationOutcome<"transmissao"> {
    if (sent.tipo === "aceito") return { tipo: "concluido", modo: "transmissao", situacao: "aceito", impedimentos: [] }
    if (sent.tipo === "repetir") return { tipo: "falha", definitiva: false, motivo: sent.motivo, esperarMs: sent.esperarMs }
    if (sent.tipo === "incerto") return { tipo: "incerto", motivo: sent.motivo }
    return { tipo: "falha", definitiva: true, motivo: sent.motivo }
}
