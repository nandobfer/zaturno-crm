import { Branch } from "@/lib/db/models/Branch"
import type { IMetaFormConfig } from "@/lib/db/models/MarketingMetaForm"
import { companyHasBranches } from "@/features/clients/services/client-access"
import { creatableColumns } from "@/features/funnel/board"
import { getFunnelBoard } from "@/features/funnel/services/funnel-board-service"
import type { ReceiptReason } from "../constants"

/** O destino ainda existe? Vale ao salvar, ao simular e a cada recebimento. */
export async function destinationIssue(companyId: string, config: { coluna: string; filialId: IMetaFormConfig["filialId"] | string }): Promise<Extract<ReceiptReason, "coluna_indisponivel" | "filial_indisponivel"> | null> {
    if (!creatableColumns(await getFunnelBoard(companyId)).some((column) => column.key === config.coluna)) return "coluna_indisponivel"
    const valid = config.filialId ? Boolean(await Branch.exists({ _id: config.filialId, companyId, ativa: true })) : !(await companyHasBranches(companyId))
    return valid ? null : "filial_indisponivel"
}
