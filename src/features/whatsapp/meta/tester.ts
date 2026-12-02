import { getIntegrationConfig } from "@/lib/integrations/config"
import { dbConnect } from "@/lib/db"
import { WhatsAppNumber } from "@/lib/db/models/WhatsAppNumber"
import { MetaWebhookState } from "@/lib/db/models/MetaWebhookState"
import { fail, type IntegrationTester } from "@/features/integrations/testers/types"
import { graphApiVersion, graphRequest } from "./graph-client"

/**
 * Teste de conexão da integração Meta: o token de verificação do webhook precisa existir (sem ele o
 * handshake da Meta falha); com o App do Zaturno preenchido, valida o app na Graph com o app token
 * (`{appId}|{appSecret}`). O envio das empresas não depende desta integração (cada número tem o seu
 * token e o seu app).
 */
export const testMeta: IntegrationTester = async ({ emit }) => {
    const config = await getIntegrationConfig("meta")
    emit("info", `Graph API ${await graphApiVersion()} · mídia recebida: ${config.inboundMediaMode === "reference" ? "só referência da Meta" : "guardada no storage"}`)
    if (!config.webhookVerifyToken) fail("Token de verificação do webhook não definido: a Meta não consegue confirmar o endereço do webhook")
    emit("success", "Token de verificação do webhook definido")

    await dbConnect()
    const [companies, state] = await Promise.all([WhatsAppNumber.distinct("companyId"), MetaWebhookState.findById("global").lean()])
    emit("info", `${companies.length} empresa(s) com número cadastrado`)
    if (state?.lastEventAt) emit("info", `Último evento do webhook: ${state.lastEventAt.toISOString()} (${state.lastOutcome ?? "—"})`)
    else emit("warn", "Nenhum evento recebido no webhook ainda")

    const appId = config.zaturnoAppId?.trim()
    if (!appId && !config.zaturnoAppSecret) return "Integração Meta pronta para receber o webhook"
    if (!appId || !/^\d+$/.test(appId)) fail("App ID do Zaturno inválido: use só dígitos")
    if (!config.zaturnoAppSecret) fail("App Secret do Zaturno não definido")
    emit("step", `GET /${appId} com o app token`)
    const result = await graphRequest<{ id?: string; name?: string }>(appId, { query: { fields: "id,name", access_token: `${appId}|${config.zaturnoAppSecret}` }, label: "Validar App do Zaturno" })
    if (!result.ok) {
        if (result.error.code === 190 || result.error.code === 101) fail("App ID ou App Secret do Zaturno recusados pela Meta")
        fail(`A Meta recusou a validação do app: ${result.error.message}`)
    }
    emit("success", `App do Zaturno: ${result.data.name ?? result.data.id ?? appId}`)
    const configId = config.embeddedSignupConfigId?.trim()
    if (configId && /^\d+$/.test(configId)) emit("success", `Cadastro incorporado disponível (Config ID ${configId}, SDK ${config.sdkVersion})`)
    else emit("warn", "Cadastro incorporado indisponível: informe o Config ID (só dígitos)")
    return "Integração Meta pronta e App do Zaturno válido"
}
