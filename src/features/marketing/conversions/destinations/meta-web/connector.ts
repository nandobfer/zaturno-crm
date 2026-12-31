import { decryptSecret } from "@/lib/crypto/secretBox"
import type { DeliverySnapshot, DestinationConnector, DestinationOutcome } from "../../destination-contract"
import type { Holder } from "../meta/delivery-engine"
import { sendMetaEvent, type MetaResponse } from "../meta/graph-client"
import { interpretSend, toOutcome } from "../meta/outcome"
import { META_WEB_CAPABILITIES, metaWebDestination, type WebDeliveryCase } from "./delivery-case"
import { webStanding } from "./eligibility"
import { buildWebEvent, type MetaWebEvent } from "./payload"

/** Conector da Meta Ads (ZC-99): simulação e transmissão usam a mesma avaliação e a mesma montagem. */

type WebMode = "simulacao" | "transmissao"
export type WebHolder = Holder<WebDeliveryCase>

export function webEventOf({ snapshot, eventId, pagina, correspondencia }: WebDeliveryCase, eventoMeta: string): MetaWebEvent {
    if (!correspondencia) throw new Error("Caso sem autorização")
    return buildWebEvent(snapshot.envelope, { eventoMeta, eventId, pagina, correspondencia })
}

function refusal<Mode extends WebMode>(modo: Mode, avaliacao: DeliverySnapshot["avaliacao"]): DestinationOutcome<Mode> | null {
    const standing = webStanding(avaliacao)
    if (standing === "elegivel") return null
    if (standing === "bloqueado") return { tipo: "concluido", modo, situacao: "bloqueado", impedimentos: avaliacao.impedimentos } as DestinationOutcome<Mode>
    return { tipo: "suspenso", situacao: standing, impedimentos: standing === "expirado" ? ["prazo_vencido"] : avaliacao.impedimentos }
}

/** Aceite com avisos continua aceito; conjunto de dados inexistente ou fora do alcance suspende o vínculo. */
export function webOutcome(response: MetaResponse): DestinationOutcome<"transmissao"> {
    if (!response.ok && response.ativoInvalido) return { tipo: "falha", definitiva: true, motivo: "associacao_invalida" }
    const outcome = toOutcome(interpretSend(response))
    const warned = response.ok && Array.isArray(response.data.messages) && response.data.messages.length > 0
    return outcome.tipo === "concluido" && warned ? { ...outcome, motivo: "aceito_com_avisos" } : outcome
}

export function webSimulation(holder: WebHolder, eventoMeta: string): DestinationConnector<"simulacao"> {
    return {
        destino: metaWebDestination(holder.current.connection!, eventoMeta),
        modo: "simulacao",
        capacidades: META_WEB_CAPABILITIES,
        processar: async ({ avaliacao }) => {
            const refused = refusal("simulacao", avaliacao)
            if (refused) return refused
            webEventOf(holder.current, eventoMeta)
            return { tipo: "concluido", modo: "simulacao", situacao: "simulado", impedimentos: [] }
        },
    }
}

/** Só pode ser chamado com a reserva do envio já gravada (`beginDispatch`). Um evento por chamada: o aceite é de cada um. */
export function webTransmission(holder: WebHolder, eventoMeta: string, onHttp: (sent: DestinationOutcome<"transmissao">) => void = () => {}, beforeSend: () => Promise<void> = async () => {}): DestinationConnector<"transmissao"> {
    return {
        destino: metaWebDestination(holder.current.connection!, eventoMeta),
        modo: "transmissao",
        capacidades: META_WEB_CAPABILITIES,
        processar: async ({ revalidar }) => {
            // A revalidação é a última leitura antes do envio; ela recusa outra revisão do vínculo.
            const fresh = await revalidar()
            if (!fresh) return { tipo: "falha", definitiva: true, motivo: "substituida" }
            const refused = refusal("transmissao", fresh.avaliacao)
            if (refused) return refused
            const connection = holder.current.connection!
            let token: string
            try {
                token = decryptSecret(connection.credencial!)
            } catch {
                return { tipo: "falha", definitiva: true, motivo: "credencial_invalida" }
            }
            const event = webEventOf(holder.current, eventoMeta)
            await beforeSend()
            const outcome = webOutcome(await sendMetaEvent(connection.datasetId, token, event))
            onHttp(outcome)
            return outcome
        },
    }
}
