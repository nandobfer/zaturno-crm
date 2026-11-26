/** Dados estruturados (JSON-LD) de uma página de agente: `WebPage` + `BreadcrumbList` (Início › agente). */
export function agentJsonLd({ origin, path, name, description, homeName }: { origin: string; path: string; name: string; description: string; homeName: string }) {
    const url = `${origin}${path}`
    return {
        "@context": "https://schema.org",
        "@graph": [
            { "@type": "WebPage", "@id": url, url, name, description, inLanguage: "pt-BR" },
            {
                "@type": "BreadcrumbList",
                itemListElement: [
                    { "@type": "ListItem", position: 1, name: homeName, item: `${origin}/` },
                    { "@type": "ListItem", position: 2, name, item: url },
                ],
            },
        ],
    }
}

/** JSON escapado para dentro de `<script>` (sem `<` cru, que fecharia a tag). */
export const serializeJsonLd = (data: unknown) => JSON.stringify(data).replace(/</g, "\\u003c")

/** Script de dados estruturados (Server Component). */
export function AgentJsonLd({ data }: { data: unknown }) {
    return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }} />
}
