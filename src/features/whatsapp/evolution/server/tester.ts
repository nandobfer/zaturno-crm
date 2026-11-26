import { getIntegrationConfig } from "@/lib/integrations/config"
import { fail, warnResult, type IntegrationTester } from "@/features/integrations/testers/types"
import { EVOLUTION_INTEGRATION_ID } from "../constants"
import { evolution, EvolutionError, type EvolutionTarget } from "./client"

/**
 * Teste da Evolution API (copiado do Opex): `GET /` (alcance e versão) + `GET /instance/fetchInstances` (chave válida).
 * Mostra quantas instâncias de WhatsApp Web as empresas têm; amarelo quando há instâncias do Zaturno que o servidor
 * não conhece mais.
 */
export const testEvolution: IntegrationTester = async ({ emit, signal }) => {
    const config = await getIntegrationConfig(EVOLUTION_INTEGRATION_ID)
    const baseUrl = config.serverUrl?.trim().replace(/\/+$/, "")
    if (!baseUrl) fail("Sem endereço do servidor: preencha o campo e salve")
    if (!config.apiKey) fail("Sem chave global: preencha o campo e salve")
    const target: EvolutionTarget = { baseUrl, apiKey: config.apiKey }

    emit("step", `GET ${baseUrl}/`)
    const info = await evolution.info({ target, signal }).catch((error: unknown) => fail(error instanceof Error ? error.message : String(error)))
    emit("success", `Evolution API ${info.version ?? "(versão não informada)"} no ar`)

    emit("step", "GET /instance/fetchInstances")
    let instances: Awaited<ReturnType<typeof evolution.fetchInstances>>
    try {
        instances = await evolution.fetchInstances({ target, signal })
    } catch (error) {
        if (error instanceof EvolutionError && error.code === "UNAUTHORIZED") fail("Chave global recusada pela Evolution API")
        fail(error instanceof Error ? error.message : String(error))
    }
    emit("success", `Chave válida (${instances.length} instância(s) no servidor)`)

    const { dbConnect } = await import("@/lib/db")
    const { WhatsAppWebInstance } = await import("@/lib/db/models/WhatsAppWebInstance")
    await dbConnect()
    const ours = (await WhatsAppWebInstance.find({ removidaEm: null }).select({ companyId: 1, evolutionName: 1 }).lean()) as Array<{ companyId: unknown; evolutionName: string }>
    const companies = new Set(ours.map((row) => String(row.companyId))).size
    emit("info", `${ours.length} instância(s) de WhatsApp Web em ${companies} empresa(s)`)
    const known = new Set(instances.map((item) => item.name))
    const missing = ours.filter((row) => !known.has(row.evolutionName)).length
    const version = info.version ? `Evolution API ${info.version}` : "Evolution API no ar"
    if (missing > 0) return warnResult(`${version}, mas ${missing} instância(s) do Zaturno não existem mais no servidor`)
    return `${version} e chave válida`
}
