import { Types } from "mongoose"
import { Branch } from "@/lib/db/models/Branch"
import { Product } from "@/lib/db/models/Product"
import { SalesAgentSettings } from "@/lib/db/models/SalesAgentSettings"
import { companyAllChannel, companyBranchChannel, publishToChannels } from "@/lib/pusher/channels"

/**
 * Apoio do Classificador (SOMENTE servidor): família dos produtos e publicação em tempo real.
 * Família = atributo "Família" do Agente Vendedor (issue #30); sem ele (ou sem valor), a categoria.
 */

export interface CatalogFamilies {
    familyOf: (productId: string) => string | null
    active: ReadonlySet<string>
    names: ReadonlyMap<string, { nome: string; sku: string; ativo: boolean }>
}

export async function loadCatalogFamilies(companyId: string): Promise<CatalogFamilies> {
    const id = new Types.ObjectId(companyId)
    const [agent, products] = await Promise.all([
        SalesAgentSettings.findOne({ companyId: id }).select("conhecimento").lean() as Promise<{ conhecimento?: { familiaAtributo?: string | null } } | null>,
        Product.find({ companyId: id }).select("_id nome sku categoria campos ativo").lean() as Promise<Array<{ _id: Types.ObjectId; nome: string; sku: string; categoria?: string; campos?: Record<string, unknown>; ativo: boolean }>>,
    ])
    const attribute = agent?.conhecimento?.familiaAtributo ?? null
    const families = new Map<string, string | null>()
    const names = new Map<string, { nome: string; sku: string; ativo: boolean }>()
    const active = new Set<string>()
    for (const product of products) {
        const key = String(product._id)
        const fromAttribute = attribute ? product.campos?.[attribute] : null
        const family = (typeof fromAttribute === "string" && fromAttribute.trim()) || product.categoria?.trim() || null
        families.set(key, family)
        names.set(key, { nome: product.nome, sku: product.sku, ativo: product.ativo !== false })
        if (product.ativo !== false) active.add(key)
    }
    return { familyOf: (productId) => families.get(productId) ?? null, active, names }
}

/**
 * Evento do Classificador para TODOS da empresa: canal `-all` e um por filial (quem tem filial restrita
 * assina só as suas). Payload mínimo, sem dado de cliente.
 */
export async function publishClassificadorEvent(companyId: string, event: string, payload: Record<string, unknown> = {}): Promise<void> {
    const branches = (await Branch.find({ companyId: new Types.ObjectId(companyId) }).select("_id").lean()) as Array<{ _id: Types.ObjectId }>
    const channels = [companyAllChannel(companyId), ...branches.map((branch) => companyBranchChannel(companyId, String(branch._id)))]
    await publishToChannels(channels, event, payload, companyId)
}
