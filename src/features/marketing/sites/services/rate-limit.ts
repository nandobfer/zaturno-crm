import { Types } from "mongoose"
import { MarketingRateBucket } from "@/lib/db/models/MarketingRateBucket"
import { fingerprint } from "./signing"

const WINDOW_MS = 60_000
const DAY_MS = 86_400_000
/** Contadores que valem para todas as empresas juntas. */
const EVERY_COMPANY = "000000000000000000000000"

/** Conta uma chamada na janela do minuto; `$inc` atômico, igual ao limite do MCP. */
export async function consumeSiteRate(companyId: string, chave: string, limit: number, now = new Date()): Promise<boolean> {
    return consume(companyId, chave, new Date(Math.floor(now.getTime() / WINDOW_MS) * WINDOW_MS), limit)
}

/** Cota do dia (UTC). A janela é marcada pelo fim: a limpeza conta dela, então o contador dura o dia inteiro. `null` = todas as empresas. */
export async function consumeDailyQuota(companyId: string | null, chave: string, limit: number, now = new Date()): Promise<boolean> {
    return consume(companyId ?? EVERY_COMPANY, `dia:${chave}`, new Date((Math.floor(now.getTime() / DAY_MS) + 1) * DAY_MS), limit)
}

async function consume(companyId: string, chave: string, janela: Date, limit: number): Promise<boolean> {
    const run = () =>
        MarketingRateBucket.findOneAndUpdate({ companyId: new Types.ObjectId(companyId), chave, janela }, { $inc: { total: 1 } }, { upsert: true, returnDocument: "after" }).lean()
    let bucket: { total: number } | null
    try {
        bucket = await run()
    } catch (error) {
        // Duas primeiras chamadas ao mesmo tempo: a segunda tentativa encontra o contador.
        if ((error as { code?: number }).code !== 11000) throw error
        bucket = await run()
    }
    return (bucket?.total ?? 1) <= limit
}

/** Origem do tráfego só como impressão: o endereço nunca é gravado. */
export function trafficKey(headers: Headers, companyId: string): string {
    const address = headers.get("cf-connecting-ip") ?? headers.get("x-real-ip") ?? headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "desconhecido"
    return fingerprint("trafego", companyId, address)
}
