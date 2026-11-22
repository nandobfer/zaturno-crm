import { engramindCodeOf } from "@engramind/client/server"
import { fail, warnResult, type IntegrationTester } from "@/features/integrations/testers/types"
import { ENGRAMIND_APP, GLOBAL_CHANNEL } from "../constants"
import { clientFor, engramindConnection } from "./client"
import { messageOf } from "./shared"

/**
 * Teste de conexão do Engramind: serviço no ar (`/health/ready`), token de app do app `zaturno`, token do
 * Agente Vendedor e o contexto do canal global. Sem token do agente: amarelo (rode a configuração automática).
 */
export const testEngramind: IntegrationTester = async ({ emit, signal }) => {
    const connection = await engramindConnection()
    if (!connection) fail("Configure a URL base e o token do app")
    const app = clientFor(connection.baseUrl, connection.appToken)
    const step = async <T,>(label: string, run: () => Promise<T>): Promise<T> => {
        emit("step", label)
        try {
            return await run()
        } catch (error) {
            const code = engramindCodeOf(error)
            fail(code === "AUTH_INVALID" ? `${label}: o Engramind recusou o token` : `${label}: ${messageOf(error)}`)
        }
    }
    const ready = await step(`GET ${connection.baseUrl}/health/ready`, () => app.ready(signal))
    if (!ready.ready) fail(`Engramind fora do ar: ${ready.detail}`)
    const me = await step("whoami (token do app)", () => app.whoami())
    if (me.kind !== "app" || me.app?.slug !== ENGRAMIND_APP) fail(`O token não é um token de app do app ${ENGRAMIND_APP}`)
    emit("success", `Token de app do app ${ENGRAMIND_APP}`)
    if (!connection.agentToken) return warnResult("Conectado, mas sem token do Agente Atendente: execute a configuração automática")
    const agent = clientFor(connection.baseUrl, connection.agentToken)
    await step("whoami (token do Agente Atendente)", () => agent.whoami())
    const view = await step(`contexto de ${GLOBAL_CHANNEL}`, () => agent.context({ channels: [GLOBAL_CHANNEL], format: "tagged" }))
    emit("success", `Contexto do canal global: ${view?.counts.full ?? 0} memória(s)`)
    return "Engramind respondendo"
}
