import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { McpRateBucket } from "@/lib/db/models/McpRateBucket"
import { MCP_RATE_LIMIT_PER_MINUTE } from "../constants"

/** Início do minuto (janela fixa do limite). */
export const rateWindowStart = (now: Date) => new Date(Math.floor(now.getTime() / 60_000) * 60_000)

/**
 * Conta uma chamada do token na janela do minuto e diz se ainda cabe no limite. `$inc` atômico com upsert:
 * várias instâncias (Vercel) somam no mesmo contador.
 */
export async function consumeRateLimit(tokenId: string, now: Date = new Date(), limit = MCP_RATE_LIMIT_PER_MINUTE): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
    await dbConnect()
    const janela = rateWindowStart(now)
    const bucket = await McpRateBucket.findOneAndUpdate(
        { tokenId: new Types.ObjectId(tokenId), janela },
        { $inc: { total: 1 } },
        { upsert: true, new: true, setDefaultsOnInsert: true },
    ).lean()
    const total = bucket?.total ?? 1
    const retryAfterSeconds = Math.max(1, Math.ceil((janela.getTime() + 60_000 - now.getTime()) / 1000))
    return { allowed: total <= limit, retryAfterSeconds }
}
