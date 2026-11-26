import type { ClientSession } from "mongoose"
import { withTotalPlanSlot } from "@/features/company-plan/services/plan-slot"

/** Vaga de número de WhatsApp da Meta (`numeros_whatsapp`), na trava `whatsapp_number_plan_locks`. */
export async function withNumberPlanSlot<T>(companyId: string, write: (session: ClientSession) => Promise<T>): Promise<T> {
    return withTotalPlanSlot(companyId, "numeros_whatsapp", "whatsapp_number_plan_locks", write)
}
