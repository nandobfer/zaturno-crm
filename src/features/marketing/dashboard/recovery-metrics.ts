import { MarketingConversionDelivery, type IMarketingConversionDelivery } from "@/lib/db/models/MarketingConversionDelivery"
import { observeDashboard } from "@/lib/analytics/metrics"
import { loggerFor } from "@/lib/logger"
import type { DeliveryStatus } from "../conversions/constants"
import { retryable } from "./evidence"

/** A entrega já é única por empresa, marco, revisão, destino e modo. Só a primeira transição emite. */
export async function measureRecovery(
    row: IMarketingConversionDelivery,
    status: DeliveryStatus,
    source: "resposta_meta" | "recusa_google" | "protocolo_google",
) {
    if (row.modo !== "transmissao" || (status !== "falha" && status !== "aceito")) return
    const { companyId, _id, revisao } = row
    const failed = status === "falha"
    if (source === "resposta_meta" ? !row.conexaoId : !row.google?.requestId || row.situacao !== "enviado" || failed !== (source === "recusa_google")) return
    if (failed && !retryable({ ...row, situacao: status, marketing: { ...row.marketing, token: null } })) return
    try {
        const result = await MarketingConversionDelivery.updateOne(
            {
                companyId,
                _id,
                revisao,
                ...(failed
                    ? { situacao: "falha", aceiteConfirmado: { $ne: true }, falhaElegivel: { $ne: true } }
                    : { falhaElegivel: true, recuperada: { $ne: true } }),
            },
            { $set: failed ? { falhaElegivel: true } : { recuperada: true } },
        )
        if (result.modifiedCount) observeDashboard("ads_painel", failed ? "elegivel" : "recuperada", Date.now())
    } catch {
        loggerFor({ companyId: String(companyId), module: "marketing" }).warn("[marketing] Não foi possível medir a recuperação")
    }
}
