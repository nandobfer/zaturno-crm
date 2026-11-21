import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { WhatsAppNumber } from "@/lib/db/models/WhatsAppNumber"
import { loggerFor } from "@/lib/logger"
import { WHATSAPP_NOT_CONFIGURED, WHATSAPP_NOT_CONFIGURED_MESSAGE } from "@/features/whatsapp/constants"
import { loadCompanyNumber } from "@/features/whatsapp/numbers/credentials"
import { readNumberSnapshot } from "@/features/whatsapp/meta/account-validation"
import type { ChannelLimitDto } from "../types"
import { messagingTierLimit } from "../utils/messaging-tier"

/**
 * Limite de 24 h do número de WhatsApp da empresa, lido na Meta a cada consulta, nesta ordem:
 * `whatsapp_business_manager_messaging_limit` do número → `messaging_limit_tier` do número
 * (descontinuado) → `whatsapp_business_manager_messaging_limit` da WABA (o limite é do portfólio).
 * A leitura boa fica no cadastro do número; se a Meta não responder, vale a última lida. Sem número:
 * 409 "não configurado". Sem nenhum dado: 502 `CHANNEL_LIMIT_UNAVAILABLE` (plano, submissão e
 * aprovação ficam travados — não há valor de reserva).
 */

export const CHANNEL_LIMIT_UNAVAILABLE = "CHANNEL_LIMIT_UNAVAILABLE"
export const CHANNEL_LIMIT_MESSAGE = "Não foi possível obter o limite de 24 h do número na Meta."

export async function getChannelLimit(ctx: CompanyContext): Promise<ChannelLimitDto> {
    const log = loggerFor({ companyId: ctx.companyId, service: "campaigns.channel-limit" })
    const number = await loadCompanyNumber(ctx.companyId)
    if (!number) throw new DomainError(409, WHATSAPP_NOT_CONFIGURED_MESSAGE, WHATSAPP_NOT_CONFIGURED)
    const stored = await WhatsAppNumber.findById(number.id).select({ limiteTier: 1, limiteFonte: 1 }).lean()
    let tier = stored?.limiteTier ?? null
    let fonte = stored?.limiteFonte ?? null
    const read = await readNumberSnapshot(number)
    if (read.ok && read.snapshot.limiteTier) {
        tier = read.snapshot.limiteTier
        fonte = read.snapshot.limiteFonte
        await WhatsAppNumber.updateOne({ _id: number.id }, { $set: { limiteTier: tier, limiteFonte: fonte, qualidade: read.snapshot.qualidade, podeEnviar: read.snapshot.podeEnviar } })
    } else if (!read.ok) {
        log.warn({ code: read.code }, "[campaigns] Meta não respondeu ao ler o limite de 24 h; usando a última leitura")
    }
    const limite = messagingTierLimit(tier)
    if (!tier || limite === undefined || !fonte) {
        log.warn({ tier }, "[campaigns] Limite de 24 h do número indisponível na Meta")
        throw new DomainError(502, CHANNEL_LIMIT_MESSAGE, CHANNEL_LIMIT_UNAVAILABLE)
    }
    return { registrationId: number.id, numero: number.displayPhoneNumber ?? number.phoneNumberId, tier, limite, fonte }
}
