import type { Types } from "mongoose"
import { Client } from "@/lib/db/models/Client"
import { loggerFor } from "@/lib/logger"

type Id = Types.ObjectId | string | null | undefined

/**
 * Contato da carteira (issue #88): zera a contagem da Devolução ao Bolsão. Contam a mensagem de uma
 * pessoa ao cliente no Atendimento (inclusive do provisório na cobertura), a venda no CRM (proposta
 * aprovada ou lead convertido) e a tarefa concluída no cliente. A compra do ERP entra pela
 * `ultimaCompraEm`, na leitura. Ponto de extensão para Registro por voz/WhatsApp e Visitas (#51).
 * Nunca derruba a ação de origem: falha vai para o log.
 */
export async function touchClientContact(companyId: string, clientId: Id, em: Date = new Date()): Promise<void> {
    if (!clientId) return
    try {
        await Client.updateOne({ _id: clientId, companyId }, { $max: { carteiraContatoEm: em }, $set: { carteiraAviso: null } })
    } catch (error) {
        loggerFor({ companyId }).error({ err: error, clientId: String(clientId) }, "[carteira] Falha ao registrar o contato do cliente")
    }
}
