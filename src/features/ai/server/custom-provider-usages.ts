import type { AiCustomProviderUsage } from "@nandobfer/integracoes/ia"
import { dbConnect } from "@/lib/db"
import { AiFeatureSettings } from "@/lib/db/models/AiFeatureSettings"
import { agentTabHref } from "../agents"
import { AI_FEATURE_LABELS, AI_PATH } from "../constants"

/**
 * Onde um provedor customizado (`custom-<slug>`) é usado nas configurações de IA do CRM (ZC-75): a confirmação da
 * exclusão (Provedores de IA) lista cada configuração com o lugar dela (principal, reserva, título, verificação de robô)
 * e o link da aba do agente. Percorre o documento inteiro de cada configuração: qualquer campo `provider` conta.
 */

/** Caminhos (`fallbacks.0`, `title`…) dos objetos com `provider` igual ao procurado; `""` = o provedor principal. */
export function providerPaths(value: unknown, providerId: string, path = ""): string[] {
    if (Array.isArray(value)) return value.flatMap((item, index) => providerPaths(item, providerId, path ? `${path}.${index}` : String(index)))
    if (!value || typeof value !== "object") return []
    const record = value as Record<string, unknown>
    const own = record.provider === providerId ? [path] : []
    return [...own, ...Object.entries(record).flatMap(([key, item]) => (key === "provider" ? [] : providerPaths(item, providerId, path ? `${path}.${key}` : key)))]
}

const PLACE_LABELS: Record<string, string> = { title: "título da conversa", robo: "verificação de robô", jev: "decisão do JEV" }

/** "principal", "reserva 2", "título da conversa"… */
export function describeProviderPath(path: string): string {
    if (path === "") return "principal"
    const fallback = /(?:^|\.)fallbacks\.(\d+)$/.exec(path)
    const owner = path.replace(/\.?fallbacks\.\d+$/, "")
    const place = owner ? (PLACE_LABELS[owner] ?? owner) : null
    if (fallback) return `${place ? `${place}, ` : ""}reserva ${Number(fallback[1]) + 1}`
    return place ?? path
}

export async function customProviderUsages(providerId: `custom-${string}`): Promise<AiCustomProviderUsage[]> {
    await dbConnect()
    const docs = await AiFeatureSettings.find({}, { feature: 1, settings: 1 }).lean()
    return docs.flatMap((doc) => {
        const paths = providerPaths(doc.settings, providerId)
        if (paths.length === 0) return []
        const label = (AI_FEATURE_LABELS as Record<string, string>)[doc.feature] ?? doc.feature
        return [{ label: `${label} (${paths.map(describeProviderPath).join(", ")})`, href: agentTabHref(doc.feature, AI_PATH) }]
    })
}
