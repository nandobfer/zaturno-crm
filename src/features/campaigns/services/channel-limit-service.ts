import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import type { ChannelLimitDto } from "../types"

/**
 * Limite de 24 h do número de envio da empresa. O canal WhatsApp está em desenvolvimento (será
 * reconstruído no produto): sem o dado não há valor de reserva, então lança 409
 * `CHANNEL_LIMIT_UNAVAILABLE` e o processo (plano, submissão, aprovação) fica travado.
 */

export const CHANNEL_LIMIT_UNAVAILABLE = "CHANNEL_LIMIT_UNAVAILABLE"
export const CHANNEL_LIMIT_MESSAGE = "Limite de 24 h do número em desenvolvimento"

export async function getChannelLimit(ctx: CompanyContext): Promise<ChannelLimitDto> {
    void ctx
    throw new DomainError(409, CHANNEL_LIMIT_MESSAGE, CHANNEL_LIMIT_UNAVAILABLE)
}
