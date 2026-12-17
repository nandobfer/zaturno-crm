import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { getAllocationOptions } from "@/features/campaigns/services/allocation-options-service"

/**
 * GET /api/{slug}/campaigns/allocation-options — formas de alocação disponíveis na etapa Agenda (ZC-90): o modo
 * "Agente Atendente" só com o agente ligado e a IA disponível (`agente.disponivel`, com o motivo quando não).
 */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await getAllocationOptions(ctx)), { permission: "campaigns.view" })
