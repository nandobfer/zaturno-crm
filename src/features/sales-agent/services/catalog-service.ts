import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Product } from "@/lib/db/models/Product"
import { getActiveCustomFields } from "@/features/custom-fields/services/custom-field-service"
import { formatCustomFieldValue } from "@/features/custom-fields/utils/format"
import { normalizeSearch } from "@/features/clients/utils/search"
import type { CustomFieldDto } from "@/features/custom-fields/types"
import type { CatalogPort, CatalogProduct } from "../engine/types"
import { searchCatalog, type CatalogFilters } from "../utils/catalog-search"

/**
 * Catálogo como o Agente Vendedor o enxerga (SOMENTE servidor): produtos ATIVOS da empresa com os
 * atributos NÃO internos, pelo rótulo. Preço, imagem, custo e atributos internos nunca entram.
 */

export const SEARCH_LIMIT = 15

export interface AgentCatalog extends CatalogPort {
    attributes: CustomFieldDto[]
    familyAttribute: CustomFieldDto | null
    all(): CatalogProduct[]
}

/** Atributos do produto que podem ir ao agente (ativos e não internos). */
export async function publicProductAttributes(companyId: string): Promise<CustomFieldDto[]> {
    return (await getActiveCustomFields(companyId, "produtos")).filter((field) => !field.interno && !field.permissao)
}

export function toCatalogProduct(product: { _id: unknown; nome: string; descricao?: string | null; categoria?: string | null; campos?: Record<string, unknown> | null }, attributes: readonly CustomFieldDto[], familyKey: string | null): CatalogProduct {
    const atributos: Record<string, string> = {}
    for (const attr of attributes) {
        const raw = product.campos?.[attr.chave]
        if (raw === undefined || raw === null || raw === "") continue
        const text = formatCustomFieldValue(attr, raw as never)
        if (text) atributos[attr.rotulo] = text
    }
    const family = familyKey ? product.campos?.[familyKey] : null
    return {
        id: String(product._id),
        nome: product.nome,
        descricao: (product.descricao ?? "").slice(0, 300),
        categoria: product.categoria ?? "",
        familia: typeof family === "string" && family ? family : null,
        atributos,
    }
}

/** Filtro puro (mesma busca do agente, sem limite): texto, atributos por rótulo e família. */
export function filterCatalog(products: readonly CatalogProduct[], filters: CatalogFilters): CatalogProduct[] {
    return searchCatalog(products, filters, Number.MAX_SAFE_INTEGER).produtos
}

/** Produtos pelos ids; o modelo às vezes devolve o nome no lugar do id — o nome exato também vale. */
export function resolveProducts(products: readonly CatalogProduct[], refs: readonly string[]): CatalogProduct[] {
    const byId = new Map(products.map((product) => [product.id, product]))
    const byName = new Map(products.map((product) => [normalizeSearch(product.nome), product]))
    const out = new Map<string, CatalogProduct>()
    for (const ref of refs) {
        const product = byId.get(ref) ?? byName.get(normalizeSearch(ref))
        if (product) out.set(product.id, product)
    }
    return [...out.values()]
}

export async function loadAgentCatalog(companyId: string, familyKey: string | null): Promise<AgentCatalog> {
    await dbConnect()
    const attributes = await publicProductAttributes(companyId)
    const familyAttribute = familyKey ? (attributes.find((attr) => attr.chave === familyKey) ?? null) : null
    const rows = await Product.find({ companyId: new Types.ObjectId(companyId), ativo: true }).select("nome descricao categoria campos").limit(5000).lean()
    const products = rows.map((row) => toCatalogProduct(row as never, attributes, familyAttribute?.chave ?? null))
    return {
        attributes,
        familyAttribute,
        all: () => products,
        async search(filters) {
            return searchCatalog(products, filters, SEARCH_LIMIT)
        },
        async byIds(ids) {
            return resolveProducts(products, ids)
        },
    }
}
