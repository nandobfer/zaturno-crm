import { formReference, siteReference } from "../../utils/form-reference"
import type { MetaWebConnectionDto } from "./types"

export interface PixelTarget {
    pixelId: string
    evento: string
}

type Connection = Pick<MetaWebConnectionDto, "modo" | "pixel" | "sites" | "mapeamentos">

/**
 * Pixel e evento que o código do site precisa usar neste formulário: os do vínculo que o atende. Quem já transmite vem
 * antes; mais de um resultado = a empresa precisa decidir. Puro.
 */
export function pixelTargets(connections: readonly Connection[], siteId: string, formId: string): PixelTarget[] {
    const references = [formReference(formId), siteReference(siteId)]
    const usable = connections.flatMap((connection) => {
        const evento = connection.mapeamentos.find((item) => item.ativo && item.formulario && references.includes(item.formulario))?.eventoMeta
        const serves = connection.modo !== "revogado" && connection.sites.some((site) => site.id === siteId)
        return serves && evento && connection.pixel.modo === "existente" && connection.pixel.pixelId ? [{ modo: connection.modo, pixelId: connection.pixel.pixelId, evento }] : []
    })
    const active = usable.filter((item) => item.modo === "transmissao")
    const chosen = (active.length > 0 ? active : usable).map(({ pixelId, evento }) => ({ pixelId, evento }))
    return chosen.filter((item, index) => chosen.findIndex((other) => other.pixelId === item.pixelId && other.evento === item.evento) === index)
}
