import { observeStageHttp } from "@/lib/analytics/metrics"
import { call, metaGet } from "../meta-whatsapp/graph-client"
import { interpretSend } from "../meta-whatsapp/outcome"

export async function verifyAsset(path: string, token: string) {
    const start = performance.now()
    const result = await metaGet(path, token)
    observeStageHttp("verificacao", result.ok ? "aceito" : "falha", (performance.now() - start) / 1000)
    return result
}
export async function postStage(dataset: string, token: string, json: string, productionAt?: Date) {
    const start = performance.now()
    const delay = productionAt ? (Date.now() - productionAt.getTime()) / 1000 : undefined
    const response = await call(`${dataset}/events`, token, { method: "POST", json })
    const result = interpretSend(response.ok && (response.data.events_received !== 1 || response.data.error) ? { ok: false, falha: "ambiguo", esperarMs: null } : response)
    observeStageHttp(
        productionAt ? "transmissao" : "teste",
        result.tipo === "aceito" ? "aceito" : result.tipo === "incerto" ? "incerto" : "falha",
        (performance.now() - start) / 1000,
        delay,
    )
    return result
}
