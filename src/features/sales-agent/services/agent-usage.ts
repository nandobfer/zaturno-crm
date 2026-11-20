import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { AgentSession } from "@/lib/db/models/AgentSession"
import { SalesAgentSettings } from "@/lib/db/models/SalesAgentSettings"

/**
 * A empresa usa o Agente Vendedor? Ligado agora ou com pelo menos um atendimento (mesmo que já
 * desligado). Empresa que nunca ligou o agente não vê a aba "Agente Vendedor" do dashboard.
 */
export async function isSalesAgentInUse(companyId: string): Promise<boolean> {
    await dbConnect()
    const id = new Types.ObjectId(companyId)
    if (await SalesAgentSettings.exists({ companyId: id, ativo: true })) return true
    return Boolean(await AgentSession.exists({ companyId: id }))
}
