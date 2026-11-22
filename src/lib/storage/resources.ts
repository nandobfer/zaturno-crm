/**
 * Recurso e empresa de uma chave do storage (módulo PURO). Toda chave do CRM segue
 * `companies/{companyId}/{segmento}/...`; o segmento diz o recurso. Usado pela medição de consumo
 * e pelo cálculo do espaço ocupado — a chave em si nunca é gravada (pode conter nome de arquivo).
 */

export const STORAGE_RESOURCES = [
    "logo",
    "conversations",
    "campaign-header-media",
    "products",
    "proposal-templates",
    "proposals",
    "quotes",
    "visits",
    "learning",
    "sales-agent-knowledge",
    "other",
] as const

export type StorageResource = (typeof STORAGE_RESOURCES)[number]

export const STORAGE_RESOURCE_LABELS: Record<StorageResource, string> = {
    logo: "Logo da empresa",
    conversations: "Mídias de conversas",
    "campaign-header-media": "Mídia de cabeçalho de campanha",
    products: "Imagens de produtos",
    "proposal-templates": "Imagens de modelos de proposta",
    proposals: "PDFs de propostas",
    quotes: "PDFs de cotações",
    visits: "Fotos de visitas",
    learning: "Vídeos e capas do Aprender",
    "sales-agent-knowledge": "Documentos da base de conhecimento do Agente Atendente",
    other: "Outros",
}

/** Segmento logo após `companies/{id}/` → recurso (o mais específico primeiro). */
const SEGMENTS: readonly { prefix: string; resource: StorageResource }[] = [
    { prefix: "campaigns/header-media/", resource: "campaign-header-media" },
    { prefix: "conversations/", resource: "conversations" },
    { prefix: "products/", resource: "products" },
    { prefix: "proposal-templates/", resource: "proposal-templates" },
    { prefix: "proposals/", resource: "proposals" },
    { prefix: "quotes/", resource: "quotes" },
    { prefix: "visits/", resource: "visits" },
    { prefix: "sales-agent/knowledge/", resource: "sales-agent-knowledge" },
    { prefix: "logo-", resource: "logo" },
]

const OBJECT_ID = /^[a-f0-9]{24}$/i

export interface StorageKeyInfo {
    /** Empresa dona do arquivo; `null` quando a chave não é de uma empresa (ex.: teste de mídia). */
    companyId: string | null
    resource: StorageResource
}

export function storageKeyInfo(key: string): StorageKeyInfo {
    // Recurso global (sem empresa): cursos e aulas do Aprender.
    if (key.startsWith("learning/") && !key.includes("..")) return { companyId: null, resource: "learning" }
    const match = /^companies\/([^/]+)\/(.*)$/.exec(key)
    if (!match || key.includes("..")) return { companyId: null, resource: "other" }
    const [, owner, rest] = match as unknown as [string, string, string]
    const resource = SEGMENTS.find((segment) => rest.startsWith(segment.prefix))?.resource ?? "other"
    return { companyId: OBJECT_ID.test(owner) ? owner : null, resource }
}

/** Rótulo do recurso (id desconhecido aparece como está). */
export function storageResourceLabel(resource: string | null): string {
    if (!resource) return STORAGE_RESOURCE_LABELS.other
    return (STORAGE_RESOURCE_LABELS as Record<string, string>)[resource] ?? resource
}
