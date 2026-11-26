import { Types } from "mongoose"
import { Branch } from "@/lib/db/models/Branch"
import { companyAllChannel, companyBranchChannel, integrationChannel, publishToChannels } from "@/lib/pusher/channels"
import { GARIMPEIRO_RUN_EVENT } from "../constants"

/**
 * Tempo real do Agente Garimpeiro (ZC-50): canal `-all` da empresa e um por filial (quem tem filial restrita assina só
 * as suas). Payload mínimo, sem dado de cliente. O histórico global recebe só o id da execução no canal da IA.
 */
export async function publishGarimpeiroEvent(companyId: string, event: string, payload: Record<string, unknown> = {}): Promise<void> {
    const branches = (await Branch.find({ companyId: new Types.ObjectId(companyId) }).select("_id").lean()) as Array<{ _id: Types.ObjectId }>
    const channels = [companyAllChannel(companyId), ...branches.map((branch) => companyBranchChannel(companyId, String(branch._id)))]
    await publishToChannels(channels, event, payload, companyId)
}

export async function publishRunUpdated(companyId: string, runId: string, status: string): Promise<void> {
    await publishGarimpeiroEvent(companyId, GARIMPEIRO_RUN_EVENT, { runId, status })
    await publishToChannels([integrationChannel("ai")], GARIMPEIRO_RUN_EVENT, { runId })
}
