import { Branch } from "@/lib/db/models/Branch"
import { loggerFor } from "@/lib/logger"
import { companyBranchChannel, publishCompanyEvent } from "@/lib/pusher/channels"
import { CUSTOM_FIELDS_EVENT, type CustomFieldEntity } from "../constants"

/**
 * `custom-fields-updated` em `-all` e nos canais de todas as filiais da empresa: quem só vê a própria filial assina só
 * o canal dela, e o catálogo de campos (ficha, lista, grupo "Dados do cliente" da campanha — ZC-87) vale para todos.
 */
export async function publishCustomFieldsUpdated(companyId: string, entidade: CustomFieldEntity): Promise<void> {
    // Nunca lança: o campo já foi gravado e auditado. Sem as filiais, publica ao menos no `-all` e registra a falha.
    let branches: Array<{ _id: unknown }> = []
    try {
        branches = (await Branch.find({ companyId }).select("_id").lean()) as Array<{ _id: unknown }>
    } catch (error) {
        loggerFor({ companyId }).warn({ err: error, entidade }, "[custom-fields] Filiais indisponíveis: aviso de tempo real só no canal geral")
    }
    await publishCompanyEvent({
        companyId,
        filialId: null,
        event: CUSTOM_FIELDS_EVENT,
        payload: { entidade },
        extraChannels: branches.map((branch) => companyBranchChannel(companyId, String(branch._id))),
    })
}
