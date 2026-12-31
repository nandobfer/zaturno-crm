import { decryptSecret } from "@/lib/crypto/secretBox"
import type { DestinationConnector } from "../../destination-contract"
import { toOutcome } from "../meta-whatsapp/connector"
import { capabilities, type StageCase } from "./delivery-case"
import { postStage } from "./graph-client"
import { serializeStage } from "./payload"

export function stageConnector(item: StageCase, mode: "simulacao" | "transmissao", authorize: () => Promise<void>): DestinationConnector<"transmissao" | "simulacao"> {
    return {
        destino: item.snapshot.envelope.destino,
        modo: mode,
        capacidades: capabilities,
        processar: async (request) => {
            const current = mode === "transmissao" ? await request.revalidar() : request
            if (!current) return { tipo: "falha", motivo: "substituida", definitiva: true }
            const { avaliacao, envelope } = current
            if (avaliacao.prazo.expirado) return { tipo: "suspenso", situacao: "expirado", impedimentos: ["prazo_vencido"] }
            if (!avaliacao.elegivel || !item.identity)
                return mode === "simulacao"
                    ? { tipo: "concluido", modo: "simulacao", situacao: "bloqueado", impedimentos: avaliacao.impedimentos }
                    : { tipo: "concluido", modo: "transmissao", situacao: "bloqueado", impedimentos: avaliacao.impedimentos }
            const json = serializeStage(envelope.destino.acaoId!, envelope.momento.ocorridaEm, item.identity.leadgenId)
            if (mode === "simulacao") return { tipo: "concluido", modo: "simulacao", situacao: "simulado", impedimentos: [] }
            let token: string
            try {
                token = decryptSecret(item.connection.credencial)
            } catch {
                return { tipo: "falha", definitiva: true, motivo: "credencial_invalida" }
            }
            await authorize()
            return toOutcome(await postStage(item.connection.datasetId, token, json, envelope.momento.ocorridaEm))
        },
    }
}
