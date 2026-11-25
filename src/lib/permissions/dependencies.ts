import type { PermissionKey } from "./catalog"

/**
 * Permissão → permissões que ela exige marcadas no mesmo perfil (além da `view` do grupo, que a
 * biblioteca já normaliza). Ligar a dependente liga os requisitos; desligar um requisito desliga
 * as dependentes. O servidor completa os requisitos ao gravar o perfil.
 */
export const PERMISSION_DEPENDENCIES: Partial<Record<PermissionKey, readonly PermissionKey[]>> = {
    "conversations.reply_others": ["conversations.reply"],
    // Ação em lote só altera o lead que a pessoa poderia alterar sozinha.
    "funnel.move_bulk": ["funnel.move"],
    "funnel.mark_lost_bulk": ["funnel.mark_lost"],
    // Ignorar em lote só fecha o que a pessoa poderia ignorar um a um (#287).
    "alerts.bulk_ignore": ["alerts.resolve"],
    // Só quem vê o Bolsão encontra os clientes sem dono (issue #88).
    "clients.portfolio.request": ["conversations.bolsao"],
    // Trocar o plano de uma empresa pela administração exige ver a empresa (ZC-12).
    "companies.plan": ["companies.view"],
    // Custos do WhatsApp (ZC-45): só quem vê o WhatsApp vê os custos; só quem vê os custos define limites.
    "settings.whatsapp.costs.view": ["settings.whatsapp.view"],
    "settings.whatsapp.costs.edit": ["settings.whatsapp.costs.view"],
}

/** Requisitos de `key`, transitivos. */
function requirementsOf(key: string, seen = new Set<string>()): string[] {
    for (const required of PERMISSION_DEPENDENCIES[key as PermissionKey] ?? []) {
        if (seen.has(required)) continue
        seen.add(required)
        requirementsOf(required, seen)
    }
    return [...seen]
}

/** Permissões que dependem (direta ou indiretamente) de `key`. */
function dependentsOf(key: string): string[] {
    return (Object.keys(PERMISSION_DEPENDENCIES) as PermissionKey[]).filter((dependent) => requirementsOf(dependent).includes(key))
}

/** Requisitos ausentes na seleção (vazio = combinação válida). */
export function missingPermissionDependencies(permissoes: readonly string[]): string[] {
    const set = new Set(permissoes)
    const missing = new Set<string>()
    for (const key of set) for (const required of requirementsOf(key)) if (!set.has(required)) missing.add(required)
    return [...missing]
}

/** Completa os requisitos das permissões marcadas (usado pelo servidor ao gravar o perfil). */
export function withPermissionDependencies<T extends string>(permissoes: readonly T[]): T[] {
    const missing = missingPermissionDependencies(permissoes) as T[]
    return missing.length ? [...permissoes, ...missing] : [...permissoes]
}

/**
 * Aplica a mudança de UMA permissão na seleção da tela: ligar liga os requisitos; desligar
 * desliga as dependentes.
 */
export function togglePermissionWithDependencies(selected: ReadonlySet<string>, key: string, on: boolean): Set<string> {
    const next = new Set(selected)
    if (on) {
        next.add(key)
        for (const required of requirementsOf(key)) next.add(required)
    } else {
        next.delete(key)
        for (const dependent of dependentsOf(key)) next.delete(dependent)
    }
    return next
}

/**
 * Ajusta a seleção nova comparando com a anterior: o que foi ligado puxa os requisitos e o que
 * foi desligado leva as dependentes. Serve a árvore que devolve a seleção inteira a cada clique.
 */
export function reconcilePermissionDependencies(previous: ReadonlySet<string>, next: ReadonlySet<string>): Set<string> {
    let result = new Set(next)
    for (const key of previous) if (!next.has(key)) result = togglePermissionWithDependencies(result, key, false)
    for (const key of next) if (!previous.has(key)) result = togglePermissionWithDependencies(result, key, true)
    return result
}
