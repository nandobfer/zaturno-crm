import { fail, warnResult, type IntegrationTester } from "@/features/integrations/testers/types"
import { isGatewayError } from "@/lib/payments/errors"
import { buildGateway, loadPaymentsSettings } from "@/lib/payments/resolve"

/**
 * Teste de conexão da integração Pagamentos (ZC-23). Só leituras inofensivas: loja, produtos, assinaturas e
 * webhooks. As permissões de criação não dá para testar sem efeito colateral — a descrição da chave as lista.
 */

const MODE_LABEL = { teste: "Modo Teste", producao: "Produção" } as const

function describe(error: unknown): string {
    return isGatewayError(error) ? error.describe() : error instanceof Error ? error.message : String(error)
}

export const testPayments: IntegrationTester = async ({ emit }) => {
    const settings = await loadPaymentsSettings()
    if (!settings.gatewayId) fail("Gateway \"Nenhum\": os botões de assinar e de contratar vagas ficam ocultos")
    emit("info", `Gateway: AbacatePay · ${MODE_LABEL[settings.modo]}`)
    if (!settings.apiKey) fail(`A chave de API do ${MODE_LABEL[settings.modo]} não está configurada`)
    if (!settings.keyMatchesMode) {
        fail(
            settings.modo === "producao"
                ? "A chave de produção precisa começar com abc_prod_: a chave informada é de outro ambiente (Modo Teste usa abc_dev_)"
                : "A chave do Modo Teste precisa começar com abc_dev_: a chave informada é de outro ambiente (produção usa abc_prod_)",
        )
    }
    emit("success", `Chave do ${MODE_LABEL[settings.modo]} no ambiente certo`)

    const gateway = buildGateway(settings.gatewayId, settings.apiKey, settings.modo)
    const run = async <T>(label: string, fn: () => Promise<T>): Promise<T> => {
        emit("step", label)
        try {
            return await fn()
        } catch (error) {
            fail(describe(error))
        }
    }

    const store = await run("GET /stores/get", () => gateway.getStore())
    emit("success", store.nome ? `Loja: ${store.nome}` : "Loja encontrada")
    const products = await run("GET /products/list", () => gateway.listProducts())
    emit("success", `${products.length} produto(s) na loja`)
    const subscriptions = await run("GET /subscriptions/list", () => gateway.listSubscriptionsCount())
    emit("success", `${subscriptions}${subscriptions >= 100 ? "+" : ""} assinatura(s)`)
    const webhooks = await run("GET /webhooks/list", () => gateway.listWebhooks())
    const registered = settings.webhook?.webhookId ? webhooks.find((item) => item.webhookId === settings.webhook?.webhookId) : undefined
    if (!registered) {
        emit("warn", "Webhook do Zaturno não registrado neste modo: os botões de assinar ficam ocultos até o registro")
        return warnResult(`Conexão OK no ${MODE_LABEL[settings.modo]}; registre o webhook`)
    }
    emit("success", `Webhook registrado: ${registered.url}`)
    return `Conexão OK no ${MODE_LABEL[settings.modo]}`
}
