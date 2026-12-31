import type { ClientSession, Types } from "mongoose"
import { MarketingMetaDispatch } from "@/lib/db/models/MarketingMetaDispatch"
import { META_HTTP_TIMEOUT_MS } from "../destinations/meta-whatsapp/constants"

/**
 * Saída de um envio à Meta (ZC-100). Entre o commit que autoriza a chamada e o fim dela, o envio lógico fica "em curso" no
 * banco (`saidaAte`). Pausar, desligar ou revogar grava a mudança, que impede saídas novas, e só conclui quando as
 * chamadas já autorizadas terminam: nenhuma começa depois da conclusão, seja qual for o processo.
 */

/** Tempo para a chamada começar, contado de antes da gravação. Passou disso, ela não sai. */
export const DEPARTURE_START_MS = 3_000
/** Início + limite da chamada + folga: depois disto nada mais pode sair, nem de um processo que parou. */
const DEPARTURE_MS = DEPARTURE_START_MS + META_HTTP_TIMEOUT_MS + 2_000
const POLL_MS = 100

/** Comparados no relógio do banco, o mesmo para todos os processos. */
const IN_COURSE = { $expr: { $gt: ["$saidaAte", "$$NOW"] } }
export const NOT_IN_COURSE = { $expr: { $lte: ["$saidaAte", "$$NOW"] } }

/** Na transação que autoriza a saída. Um envio já dado como interrompido não sai. */
export async function registerDeparture(companyId: Types.ObjectId, token: string, session?: ClientSession): Promise<void> {
    const saved = await MarketingMetaDispatch.updateOne({ companyId, token, situacao: "transmitindo" }, [{ $set: { saidaAte: { $add: ["$$NOW", DEPARTURE_MS] } } }], { session, updatePipeline: true })
    if (saved.matchedCount === 0) throw new Error("Envio encerrado antes da saída")
}

/** Chamar depois de gravar a mudança que impede novas saídas. Espera só as chamadas autorizadas antes dela. */
export async function awaitDepartures(companyId: Types.ObjectId): Promise<void> {
    const pending = async (where: object) => ((await MarketingMetaDispatch.find({ ...where, companyId, situacao: "transmitindo", ...IN_COURSE }, "token").lean()) as Array<{ token: string }>).map((item) => item.token)
    let tokens = await pending({})
    while (tokens.length > 0) {
        await new Promise((resolve) => setTimeout(resolve, POLL_MS))
        tokens = await pending({ token: { $in: tokens } })
    }
}
