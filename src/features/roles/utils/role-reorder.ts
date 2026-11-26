import { arrayMove } from "@dnd-kit/sortable"

/**
 * Nova ordem completa da lista depois de soltar `activeId` sobre `overId`, ou `null` quando não muda nada: soltou no
 * mesmo lugar, fora da lista, ou o perfil arrastado ou o de destino está protegido (acima do perfil mais alto de quem
 * ordena). A MESMA regra na tabela e nos cards do celular.
 */
export function nextRoleOrder<R extends { _id: string }>(roles: readonly R[], activeId: string, overId: string | null | undefined, podeReordenar: (role: R) => boolean): string[] | null {
    if (!overId || activeId === overId) return null
    const ativo = roles.find((role) => role._id === activeId)
    const destino = roles.find((role) => role._id === overId)
    if (!ativo || !destino || !podeReordenar(ativo) || !podeReordenar(destino)) return null
    const atual = roles.map((role) => role._id)
    return arrayMove(atual, atual.indexOf(activeId), atual.indexOf(overId))
}
