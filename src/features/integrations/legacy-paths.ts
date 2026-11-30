import { integrationPath } from "@/lib/integrations/catalog"

/**
 * Endereço salvo da antiga aba "Provedores" da "Inteligência artificial" por query (`/administracao/integracoes/ai?aba=
 * provedores` e `/ia?aba=provedores`, de antes das abas no caminho; ZC-75): leva a "Provedores de IA", e não a
 * "Agentes". Devolve o destino ou `null`.
 */
export function legacyProvidersRedirect(slug: readonly string[], searchParams: Record<string, string | string[] | undefined>): string | null {
    const aba = searchParams.aba
    const isProviders = Array.isArray(aba) ? aba.includes("provedores") : aba === "provedores"
    if (!isProviders || slug.length !== 1 || (slug[0] !== "ai" && slug[0] !== "ia")) return null
    return integrationPath("ai_providers")
}
