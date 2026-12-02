import { getIntegrationConfig } from "@/lib/integrations/config"
import { META_EMBEDDED_SIGNUP_CONFIG_ID_DEFAULT, META_SDK_VERSION_DEFAULT } from "@/lib/integrations/catalog"
import type { EmbeddedSignupConfigDto } from "./types"

/**
 * Configuração do Cadastro incorporado (ZC-81), lida da integração Meta. Só valores públicos saem daqui (App ID, Config
 * ID e versão do SDK); o App Secret do Zaturno fica no servidor (`getEmbeddedSignupSecrets`).
 */

const DIGITS = /^\d+$/
const SDK_VERSION = /^v\d+\.\d+$/

export const EMBEDDED_SIGNUP_UNAVAILABLE_MESSAGE = "O Cadastro incorporado ainda não foi configurado pelo administrador do Zaturno."

interface ResolvedConfig {
    appId: string | null
    appSecret: string | null
    configId: string | null
    sdkVersion: string
}

async function resolve(): Promise<ResolvedConfig> {
    try {
        const config = await getIntegrationConfig("meta")
        const appId = config.zaturnoAppId?.trim() ?? ""
        const configId = (config.embeddedSignupConfigId ?? META_EMBEDDED_SIGNUP_CONFIG_ID_DEFAULT).trim()
        const sdkVersion = String(config.sdkVersion ?? "").trim()
        return {
            appId: DIGITS.test(appId) ? appId : null,
            appSecret: config.zaturnoAppSecret?.trim() || null,
            configId: DIGITS.test(configId) ? configId : null,
            sdkVersion: SDK_VERSION.test(sdkVersion) ? sdkVersion : META_SDK_VERSION_DEFAULT,
        }
    } catch {
        return { appId: null, appSecret: null, configId: null, sdkVersion: META_SDK_VERSION_DEFAULT }
    }
}

/** Disponível com App ID, App Secret e Config ID do Zaturno na integração Meta. */
export async function getEmbeddedSignupConfig(): Promise<EmbeddedSignupConfigDto> {
    const config = await resolve()
    const disponivel = Boolean(config.appId && config.appSecret && config.configId)
    return {
        disponivel,
        appId: disponivel ? config.appId : null,
        configId: disponivel ? config.configId : null,
        sdkVersion: config.sdkVersion,
        motivo: disponivel ? null : EMBEDDED_SIGNUP_UNAVAILABLE_MESSAGE,
    }
}

/** App do Zaturno com o segredo — SOMENTE servidor (troca do code e validação do token). `null` = indisponível. */
export async function getEmbeddedSignupSecrets(): Promise<{ appId: string; appSecret: string } | null> {
    const config = await resolve()
    if (!config.appId || !config.appSecret || !config.configId) return null
    return { appId: config.appId, appSecret: config.appSecret }
}
