import { getIntegrationConfig } from "@/lib/integrations/config"
import { META_SDK_VERSION_DEFAULT } from "@/lib/integrations/catalog"
import type { LeadAdsLoginConfigDto } from "./types"

/** Parâmetros globais dos formulários da Meta (ZC-96), na integração Meta. O segredo do app nunca sai do servidor. */

const DIGITS = /^\d+$/
const SDK_VERSION = /^v\d+\.\d+$/

export const LEAD_ADS_UNAVAILABLE_MESSAGE = "A conexão com formulários da Meta ainda não foi configurada pelo administrador do Zaturno."

interface LeadAdsConfig {
    appId: string | null
    appSecret: string | null
    configId: string | null
    verifyToken: string | null
    sdkVersion: string
}

export async function getLeadAdsConfig(): Promise<LeadAdsConfig> {
    const config = await getIntegrationConfig("meta").catch(() => null)
    const digits = (value: string | undefined) => (value && DIGITS.test(value.trim()) ? value.trim() : null)
    const sdkVersion = String(config?.sdkVersion ?? "").trim()
    return {
        appId: digits(config?.zaturnoAppId),
        appSecret: config?.zaturnoAppSecret?.trim() || null,
        configId: digits(config?.leadAdsConfigId),
        verifyToken: config?.leadAdsVerifyToken?.trim() || null,
        sdkVersion: SDK_VERSION.test(sdkVersion) ? sdkVersion : META_SDK_VERSION_DEFAULT,
    }
}

export async function getLeadAdsLoginConfig(): Promise<LeadAdsLoginConfigDto> {
    const { appId, appSecret, configId, verifyToken, sdkVersion } = await getLeadAdsConfig()
    // Sem o token de verificação, a Meta não tem para onde mandar os eventos: conectar pareceria funcionar.
    const disponivel = Boolean(appId && appSecret && configId && verifyToken)
    return { disponivel, appId: disponivel ? appId : null, configId: disponivel ? configId : null, sdkVersion, motivo: disponivel ? null : LEAD_ADS_UNAVAILABLE_MESSAGE }
}
