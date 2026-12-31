import type { DestinationOutcome } from "../../destination-contract"
import type { AttentionCode, SendReason } from "./constants"
import type { MetaResponse } from "./graph-client"

/** Resultado de um envio. `incerto` nunca é repetido sozinho: a Meta não deduplica eventos de mensageria. */
export type SendOutcome =
    | { tipo: "aceito" }
    | { tipo: "recusado"; motivo: "recusado" }
    | { tipo: "suspenso"; motivo: Extract<AttentionCode, SendReason> }
    | { tipo: "repetir"; motivo: "limite" | "rede"; esperarMs: number | null }
    | { tipo: "incerto"; motivo: "sem_confirmacao" }

export function interpretSend(response: MetaResponse): SendOutcome {
    // Resposta 2xx sem a contagem de recebidos não comprova o recebimento.
    if (response.ok) return Number(response.data.events_received) >= 1 ? { tipo: "aceito" } : { tipo: "incerto", motivo: "sem_confirmacao" }
    switch (response.falha) {
        case "credencial":
            return { tipo: "suspenso", motivo: "credencial_invalida" }
        case "permissao":
            return { tipo: "suspenso", motivo: "permissao_negada" }
        case "limite":
        case "rede":
            return { tipo: "repetir", motivo: response.falha, esperarMs: response.esperarMs }
        case "ambiguo":
            return { tipo: "incerto", motivo: "sem_confirmacao" }
        case "recusado":
            return { tipo: "recusado", motivo: "recusado" }
    }
}

export function toOutcome(sent: SendOutcome): DestinationOutcome<"transmissao"> {
    if (sent.tipo === "aceito") return { tipo: "concluido", modo: "transmissao", situacao: "aceito", impedimentos: [] }
    if (sent.tipo === "repetir") return { tipo: "falha", definitiva: false, motivo: sent.motivo, esperarMs: sent.esperarMs }
    if (sent.tipo === "incerto") return { tipo: "incerto", motivo: sent.motivo }
    return { tipo: "falha", definitiva: true, motivo: sent.motivo }
}
