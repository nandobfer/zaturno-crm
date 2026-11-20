import type { ServicePerfilNoBalao } from "@/lib/integrations/catalog"

/**
 * Quem responde conversa de outra pessoa (GO-DEV-752): perfil exibido no balão, pílula
 * "{nome} ({perfil}) respondeu nesta conversa" e quando o perfil aparece.
 */

/** Perfil exibido: o cargo ativo mais alto na hierarquia (posição 0 é o topo). */
export function senderRoleName(roles: readonly { nome: string; posicao: number; ativo?: boolean }[]): string | null {
    const active = roles.filter((role) => role.ativo !== false && role.nome.trim())
    if (!active.length) return null
    return [...active].sort((a, b) => a.posicao - b.posicao)[0].nome
}

/**
 * A pílula entra na PRIMEIRA resposta de quem não é o responsável depois da última mensagem do
 * responsável (uma vez por pessoa a cada sequência, não em cada mensagem).
 */
export function shouldRecordOtherReplyPill(lastOwnerMessageAt: Date | null, lastPillOfSenderAt: Date | null): boolean {
    if (!lastPillOfSenderAt) return true
    if (!lastOwnerMessageAt) return false
    return lastOwnerMessageAt.getTime() > lastPillOfSenderAt.getTime()
}

/** O balão mostra o perfil? Mensagens antigas (sem perfil gravado) mostram só o nome. */
export function showSenderProfile(setting: ServicePerfilNoBalao, message: { autor: string; autorPerfil?: string | null; porOutro?: boolean }): boolean {
    if (message.autor !== "usuario" || !message.autorPerfil) return false
    return setting === "todos" || Boolean(message.porOutro)
}
