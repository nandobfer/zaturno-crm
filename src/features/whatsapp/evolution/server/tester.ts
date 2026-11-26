import { getIntegrationConfig } from "@/lib/integrations/config"
import { fail, warnResult, type IntegrationTester } from "@/features/integrations/testers/types"
import { EVOLUTION_INTEGRATION_ID } from "../constants"
import { evolution, EvolutionError, type EvolutionTarget } from "./client"

/**
 * Teste da Evolution API (copiado do Opex): `GET /instance/fetchInstances` (alcance e chave válida, rota local da
 * Evolution) e, à parte, `GET /` só para a versão. O `GET /` da 2.3.8 consulta `web.whatsapp.com` a cada chamada (sem
 * timeout): quando essa consulta externa demora, ele trava sem que a Evolution esteja fora do ar. Por isso a versão tem
 * timeout curto e a falha dela não muda o resultado.
 * Mostra quantas instâncias de WhatsApp Web as empresas têm; amarelo quando há instâncias do Zaturno que o servidor
 * não conhece mais.
 */
/** Prazo da leitura da versão (`GET /`), que depende de uma consulta externa da Evolution. */
export const VERSION_TIMEOUT_MS = 5_000

export const testEvolution: IntegrationTester = async ({ emit, signal }) => {
    const config = await getIntegrationConfig(EVOLUTION_INTEGRATION_ID)
    const baseUrl = config.serverUrl?.trim().replace(/\/+$/, "")
    if (!baseUrl) fail("Sem endereço do servidor: preencha o campo e salve")
    if (!config.apiKey) fail("Sem chave global: preencha o campo e salve")
    const target: EvolutionTarget = { baseUrl, apiKey: config.apiKey }

    emit("step", `GET ${baseUrl}/instance/fetchInstances`)
    let instances: Awaited<ReturnType<typeof evolution.fetchInstances>>
    try {
        instances = await evolution.fetchInstances({ target, signal })
    } catch (error) {
        if (error instanceof EvolutionError && error.code === "UNAUTHORIZED") fail("Chave global recusada pela Evolution API")
        fail(error instanceof Error ? error.message : String(error))
    }
    emit("success", `Evolution API no ar e chave válida (${instances.length} instância(s) no servidor)`)

    emit("step", "GET / (versão)")
    const info = await evolution.info({ target, signal, timeoutMs: VERSION_TIMEOUT_MS }).catch(() => null)
    if (info?.version) emit("info", `Versão ${info.version}`)
    else emit("info", "Versão indisponível agora (a Evolution consulta o WhatsApp Web para informá-la)")

    const { dbConnect } = await import("@/lib/db")
    const { WhatsAppWebInstance } = await import("@/lib/db/models/WhatsAppWebInstance")
    await dbConnect()
    const ours = (await WhatsAppWebInstance.find({ removidaEm: null }).select({ companyId: 1, evolutionName: 1 }).lean()) as Array<{ companyId: unknown; evolutionName: string }>
    const companies = new Set(ours.map((row) => String(row.companyId))).size
    emit("info", `${ours.length} instância(s) de WhatsApp Web em ${companies} empresa(s)`)
    const known = new Set(instances.map((item) => item.name))
    const missing = ours.filter((row) => !known.has(row.evolutionName)).length
    const version = info?.version ? `Evolution API ${info.version}` : "Evolution API no ar"
    if (missing > 0) return warnResult(`${version}, mas ${missing} instância(s) do Zaturno não existem mais no servidor`)
    return `${version} e chave válida`
}
