import type { Types } from "mongoose"
import { marketingAvailability } from "../../conversions/services/availability"
import { getRetentionPolicy } from "../../services/policy-service"
import { keepsAuthority, keepsRequester } from "./authority"
import type { GoogleContext } from "./evaluate"

/** Plano, configuração, prazos e autoridade lidos agora. A última conferência antes da chamada pede um contexto novo. */
export async function googleContext(companyId: Types.ObjectId): Promise<GoogleContext> {
    const now = new Date()
    const [availability, policy] = await Promise.all([marketingAvailability(String(companyId), now), getRetentionPolicy()])
    // Num mesmo lote, cada pessoa é conferida uma vez.
    const known = new Map<string, Promise<boolean>>()
    const authority: GoogleContext["authority"] = (company, userId) => {
        const key = userId ?? ""
        const answer = known.get(key) ?? keepsAuthority(String(company), userId)
        known.set(key, answer)
        return answer
    }
    return { availability, policy, now, authority, requester: keepsRequester }
}
