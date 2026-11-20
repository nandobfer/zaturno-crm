import { Types } from "mongoose"

/**
 * Conversas com não lida de quem olha: sem responsável (fila ou Bolsão) ou com ela como
 * responsável (mesma regra de `unreadBelongsTo`). Usada pelo filtro "Não lidas" e pelo indicador
 * de conversas não lidas do hub de empresas.
 */
export function unreadForViewerFilter(viewerId: string): Record<string, unknown> {
    return { "naoLidas.total": { $gt: 0 }, responsavelId: { $in: [null, new Types.ObjectId(viewerId)] } }
}
