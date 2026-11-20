import { Branch } from "@/lib/db/models/Branch"
import { companyBranchChannel } from "@/lib/pusher/channel-names"
import { publishCompanyEvent } from "@/lib/pusher/channels"
import { COMPANY_IDENTITY_UPDATED_EVENT } from "@/lib/companies/identity"
import { loggerFor } from "@/lib/logger"

/**
 * Identidade do CRM mudou (cor, logo, nome, descrição, ícone, capa ou fundo do menu): avisa o hub e o seletor de
 * CRM de quem tem acesso (#189/#190). Vai no canal da empresa e no de cada filial, porque quem tem escopo de
 * filial só assina os das suas filiais. Payload mínimo: o id da empresa. Nunca lança: roda depois da mutação
 * persistida e auditada, e uma falha aqui (inclusive ao listar as filiais) só vai para o log.
 */
export async function publishCompanyIdentityUpdated(companyId: string): Promise<void> {
    try {
        const branches = await Branch.find({ companyId }).select("_id").lean()
        await publishCompanyEvent({
            companyId,
            filialId: null,
            event: COMPANY_IDENTITY_UPDATED_EVENT,
            payload: { companyId },
            extraChannels: branches.map((branch) => companyBranchChannel(companyId, String(branch._id))),
        })
    } catch (error) {
        loggerFor({ companyId }).warn({ err: error }, "[companies] Falha ao avisar a mudança de identidade em tempo real")
    }
}
