import type { ClientSession, Types } from "mongoose"
import { MarketingMetaDeparture } from "@/lib/db/models/MarketingMetaDeparture"
import { MarketingMetaDispatch } from "@/lib/db/models/MarketingMetaDispatch"
import { loggerFor } from "@/lib/logger"
import { META_HTTP_TIMEOUT_MS } from "../destinations/meta-whatsapp/constants"

/**
 * Saída de um envio à Meta (ZC-100). Entre o commit que autoriza a chamada e o fim dela, existe no banco um registro só
 * dela (`MarketingMetaDeparture`), que a mescla e a eliminação do envio lógico não alcançam. Pausar, desligar ou revogar grava a mudança, que impede saídas novas, e só conclui quando as
 * chamadas já autorizadas terminam: nenhuma começa depois da conclusão, seja qual for o processo.
 */

/** Tempo para a chamada começar, contado de antes da gravação. Passou disso, ela não sai. */
export const DEPARTURE_START_MS = 3_000
/** Início + limite da chamada + folga: depois disto nada mais pode sair, nem de um processo que parou. */
const DEPARTURE_MS = DEPARTURE_START_MS + META_HTTP_TIMEOUT_MS + 2_000
const POLL_MS = 100

/** Comparados no relógio do banco, o mesmo para todos os processos. */
const IN_COURSE = { $expr: { $gt: ["$ate", "$$NOW"] } }
export const NOT_IN_COURSE = { $expr: { $lte: ["$saidaAte", "$$NOW"] } }

export interface Departure {
    companyId: Types.ObjectId
    /** O token do envio lógico (`beginDispatch`). */
    token: string
    conexaoId: Types.ObjectId
    consentIds: Types.ObjectId[]
}

/** Na transação que autoriza a saída. Um envio já dado como interrompido, ou absorvido por mescla, não sai. */
export async function registerDeparture({ companyId, token, conexaoId, consentIds }: Departure, session?: ClientSession): Promise<void> {
    const until = { $add: ["$$NOW", DEPARTURE_MS] }
    const saved = await MarketingMetaDispatch.updateOne({ companyId, token, situacao: "transmitindo" }, [{ $set: { saidaAte: until } }], { session, updatePipeline: true })
    if (saved.matchedCount === 0) throw new Error("Envio encerrado antes da saída")
    await registerTestDeparture({ companyId, token, conexaoId, consentIds }, session)
}

export async function registerTestDeparture({ companyId, token, conexaoId, consentIds }: Departure, session?: ClientSession): Promise<void> {
    const until = { $add: ["$$NOW", DEPARTURE_MS] }
    // O prazo entra em seguida, na mesma transação, para usar o relógio do banco.
    await MarketingMetaDeparture.create([{ companyId, token, conexaoId, consentIds, ate: new Date(0) }], { session })
    await MarketingMetaDeparture.updateOne({ companyId, token }, [{ $set: { ate: until } }], { session, updatePipeline: true })
}

/** A chamada terminou ou não vai sair. Se falhar, o registro vence sozinho. */
export async function endDeparture(companyId: Types.ObjectId, token: string): Promise<void> {
    try {
        await MarketingMetaDeparture.deleteOne({ companyId, token })
    } catch (error) {
        loggerFor({ companyId: String(companyId), module: "marketing" }).warn({ err: error }, "[marketing] Fim da chamada à Meta não registrado")
    }
}

/** O que a mudança atinge. Sem recorte, a empresa inteira: só para o que desliga o compartilhamento dela. */
export type DepartureScope = { conexaoId: Types.ObjectId } | { consentIds: readonly Types.ObjectId[] }

/** Chamar depois de gravar a mudança que impede novas saídas. Espera só as chamadas atingidas e autorizadas antes dela. */
export async function awaitDepartures(companyId: Types.ObjectId, scope?: DepartureScope): Promise<void> {
    const affected = !scope ? {} : "conexaoId" in scope ? { conexaoId: scope.conexaoId } : { consentIds: { $in: [...scope.consentIds] } }
    const pending = async (where: object) => ((await MarketingMetaDeparture.find({ companyId, ...affected, ...where, ...IN_COURSE }, "token").lean()) as Array<{ token: string }>).map((item) => item.token)
    let tokens = await pending({})
    while (tokens.length > 0) {
        await new Promise((resolve) => setTimeout(resolve, POLL_MS))
        tokens = await pending({ token: { $in: tokens } })
    }
}
