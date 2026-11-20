/**
 * Dono das não lidas de uma conversa: o responsável; sem responsável (fila ou Bolsão), qualquer
 * pessoa. Só para o dono a não lida é pendência própria (destaque e filtro "Não lidas"); para os
 * demais ela aparece em cinza, como "Não lida por {responsável}". Sem Mongoose: roda no cliente.
 */
export function unreadBelongsTo(responsavelId: string | null | undefined, viewerId: string | null | undefined): boolean {
    return !responsavelId || responsavelId === viewerId
}
