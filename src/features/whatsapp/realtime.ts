import { Branch } from "@/lib/db/models/Branch"
import { companyBranchChannel, publishCompanyEvent } from "@/lib/pusher/channels"

/**
 * Evento do canal WhatsApp da empresa (número, templates): vale para todos, então vai ao canal
 * `-all` e aos canais de filial (quem tem filial restrita só assina esses). Payload mínimo.
 */
export async function publishWhatsAppEvent(companyId: string, event: string, payload: Record<string, unknown>): Promise<void> {
    const branches = await Branch.find({ companyId }).select("_id").lean()
    await publishCompanyEvent({ companyId, filialId: null, event, payload, extraChannels: branches.map((branch) => companyBranchChannel(companyId, String(branch._id))) })
}
