import { MarketingConversionDelivery, type IMarketingConversionDelivery } from "@/lib/db/models/MarketingConversionDelivery"
import { observeDashboard } from "@/lib/analytics/metrics"
import { loggerFor } from "@/lib/logger"
import type { DeliveryStatus } from "../conversions/constants"

/** A entrega já é única por empresa, marco, revisão, destino e modo. Só a primeira transição emite. */
export async function measureRecovery(row: IMarketingConversionDelivery, status: DeliveryStatus) {
    if (row.modo !== "transmissao" || (status !== "falha" && status !== "aceito")) return
    const { companyId, _id, revisao } = row
    const failed = status === "falha"
    try {
        const result = await MarketingConversionDelivery.updateOne(
            { companyId, _id, revisao, ...(failed ? { falhaElegivel: { $ne: true } } : { falhaElegivel: true, recuperada: { $ne: true } }) },
            { $set: failed ? { falhaElegivel: true } : { recuperada: true } },
        )
        if (result.modifiedCount) observeDashboard("ads_painel", failed ? "elegivel" : "recuperada", Date.now())
    } catch {
        loggerFor({ companyId: String(companyId), module: "marketing" }).warn("[marketing] Não foi possível medir a recuperação")
    }
}
