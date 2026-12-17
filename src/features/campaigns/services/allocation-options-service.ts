import type { CompanyContext } from "@/lib/auth/context"
import { salesAgentAvailableFor } from "@/features/sales-agent/services/availability"
import type { AllocationOptionsDto } from "../types"

/** Formas de alocação da etapa Agenda (ZC-90): a mesma regra que o servidor confere ao gravar, submeter e aprovar. */
export async function getAllocationOptions(ctx: CompanyContext): Promise<AllocationOptionsDto> {
    return { agente: await salesAgentAvailableFor(ctx.companyId) }
}
