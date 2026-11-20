import { Branch } from "@/lib/db/models/Branch"
import { companyAllChannel, companyBranchChannel, publishToChannels } from "@/lib/pusher/channels"

/**
 * Tempo real do catálogo (produtos e ofertas): publica em `-all` e nos canais das filiais
 * alcançadas — todas as filiais da empresa, ou só as da oferta. Quem tem escopo de filial assina
 * os canais das suas filiais, então um produto (sem filial) precisa chegar a todos eles.
 * Payload mínimo (ids). Nunca lança.
 */
export async function publishCatalogEvent(companyId: string, event: string, payload: Record<string, unknown>, filiais: "todas" | Array<{ toString(): string }> = "todas"): Promise<void> {
    const branchIds =
        filiais === "todas"
            ? await Branch.find({ companyId })
                  .select("_id")
                  .lean()
                  .then((rows) => rows.map((branch) => String(branch._id)))
                  .catch(() => [] as string[])
            : filiais.map(String)
    await publishToChannels([companyAllChannel(companyId), ...branchIds.map((id) => companyBranchChannel(companyId, id))], event, payload, companyId)
}
