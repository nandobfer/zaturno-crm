import type { Types } from "mongoose"
import { decryptSecret, encryptSecret } from "@/lib/crypto/secretBox"
import { MarketingGoogleConnection, type IMarketingGoogleConnection } from "@/lib/db/models/MarketingGoogleConnection"
import { publishMarketingUpdated } from "../../services/events"
import { GOOGLE_PROCESSING } from "../constants"
import { GrantRevokedError, refreshAccess } from "../oauth"

/** A conexão não consegue falar com o Google: depende de uma pessoa reconectar. */
export class ConnectionUnavailable extends Error {}
/** Outra execução está renovando, ou o Google não respondeu: tente de novo em instantes. */
export class TokenBusy extends Error {}

const load = async (companyId: Types.ObjectId, connectionId: Types.ObjectId) => (await MarketingGoogleConnection.findOne({ _id: connectionId, companyId }).lean()) as IMarketingGoogleConnection | null

const valid = (connection: IMarketingGoogleConnection) => (connection.accessToken && connection.accessVenceEm && connection.accessVenceEm.getTime() > Date.now() ? decryptSecret(connection.accessToken) : null)

export async function markReconnect(companyId: Types.ObjectId, connectionId: Types.ObjectId): Promise<void> {
    const changed = await MarketingGoogleConnection.updateOne({ _id: connectionId, companyId, situacao: "ativa" }, { $set: { situacao: "reconectar", accessToken: null, accessVenceEm: null, renovandoAte: null } })
    if (changed.modifiedCount > 0) await publishMarketingUpdated(String(companyId)).catch(() => undefined)
}

/** Acesso válido da conexão. Uma renovação por vez: quem não conseguiu a reserva usa o acesso que a outra gravou. */
export async function accessTokenOf(companyId: Types.ObjectId, connectionId: Types.ObjectId): Promise<string> {
    const connection = await load(companyId, connectionId)
    if (connection?.situacao !== "ativa" || !connection.refreshToken) throw new ConnectionUnavailable()
    const current = valid(connection)
    if (current) return current
    const now = new Date()
    const reserved = (await MarketingGoogleConnection.findOneAndUpdate(
        { _id: connectionId, companyId, situacao: "ativa", $or: [{ renovandoAte: null }, { renovandoAte: { $lte: now } }] },
        { $set: { renovandoAte: new Date(now.getTime() + 2 * GOOGLE_PROCESSING.timeoutMs) } },
        { returnDocument: "after" },
    ).lean()) as IMarketingGoogleConnection | null
    if (!reserved?.refreshToken) throw new TokenBusy()
    const renewed = valid(reserved)
    const own = { _id: connectionId, companyId, renovandoAte: reserved.renovandoAte }
    if (renewed) {
        await MarketingGoogleConnection.updateOne(own, { $set: { renovandoAte: null } })
        return renewed
    }
    try {
        const tokens = await refreshAccess(decryptSecret(reserved.refreshToken))
        const saved = await MarketingGoogleConnection.updateOne(own, {
            $set: { accessToken: encryptSecret(tokens.accessToken), accessVenceEm: tokens.venceEm, renovandoAte: null, ...(tokens.refreshToken ? { refreshToken: encryptSecret(tokens.refreshToken) } : {}) },
        })
        // Desconectada ou reconectada enquanto renovava: este acesso não vale mais aqui.
        if (saved.matchedCount === 0) throw new TokenBusy()
        return tokens.accessToken
    } catch (error) {
        if (error instanceof GrantRevokedError) {
            const still = await MarketingGoogleConnection.exists(own)
            if (still) await markReconnect(companyId, connectionId)
            throw new ConnectionUnavailable()
        }
        await MarketingGoogleConnection.updateOne(own, { $set: { renovandoAte: null } })
        throw error instanceof TokenBusy ? error : new TokenBusy()
    }
}
