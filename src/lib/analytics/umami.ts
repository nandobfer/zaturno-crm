/**
 * Umami (analytics.nandoburgos.dev, container do host em /home/umami). O id do site é público (vai no HTML de qualquer
 * forma) e o `data-domains` limita a contagem aos domínios de produção: dev, prévias e localhost não geram visitas.
 */
export const UMAMI_SCRIPT_URL = "https://analytics.nandoburgos.dev/script.js"
export const UMAMI_WEBSITE_ID = "eb0c21ff-ce84-4452-9a51-08bb6d3bb8c0"
export const UMAMI_DOMAINS = ["zaturno.com.br", "zaturno.nandoburgos.dev"] as const

export function umamiScriptAttributes() {
    return { src: UMAMI_SCRIPT_URL, "data-website-id": UMAMI_WEBSITE_ID, "data-domains": UMAMI_DOMAINS.join(",") }
}
