import { Branch } from "@/lib/db/models/Branch"
import { companyBranchChannel, publishCompanyEvent } from "@/lib/pusher/channels"
import { CUSTOM_FIELDS_EVENT, type CustomFieldEntity } from "../constants"

/**
 * `custom-fields-updated` em `-all` e nos canais de todas as filiais da empresa: quem só vê a própria filial assina só
 * o canal dela, e o catálogo de campos (ficha, lista, grupo "Dados do cliente" da campanha — ZC-87) vale para todos.
 */
export async function publishCustomFieldsUpdated(companyId: string, entidade: CustomFieldEntity): Promise<void> {
    const branches = (await Branch.find({ companyId }).select("_id").lean()) as Array<{ _id: unknown }>
    await publishCompanyEvent({
        companyId,
        filialId: null,
        event: CUSTOM_FIELDS_EVENT,
        payload: { entidade },
        extraChannels: branches.map((branch) => companyBranchChannel(companyId, String(branch._id))),
    })
}
