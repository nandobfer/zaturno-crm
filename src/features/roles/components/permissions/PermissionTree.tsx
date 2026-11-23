"use client"

import { useMemo, useState } from "react"
import { filterPermissionNodes, isPermissionLeaf, toggleNode, type PermissionBranchDef, type PermissionNodeDef } from "@nandobfer/perfix"
import { Alert } from "@/components/zaturno/alert"
import { Search } from "@/components/zaturno/search"
import { cn } from "@/lib/utils"
import { catalog, PERMISSION_TREE, WILDCARD } from "@/lib/permissions/catalog"
import { PermissionModuleCard } from "./PermissionModuleCard"

interface PermissionTreeProps {
    /** Chaves de folha marcadas. Pode conter o coringa `"*"`. */
    selected: ReadonlySet<string>
    onChange: (next: Set<string>) => void
    readOnly?: boolean
    /** Campo de busca no topo. */
    searchable?: boolean
    className?: string
    /** Árvore já filtrada (ex.: perfis da empresa, ZC-26); ausente = o catálogo inteiro. */
    nodes?: readonly PermissionBranchDef[]
    /** Chaves do perfil que esta árvore não mostra e que continuam no perfil ao salvar (ZC-26, P3). */
    hiddenCount?: number
}

/**
 * A árvore de permissões do catálogo (copiada do Smart Desk).
 *
 * TOTALMENTE CONTROLADA: o único estado daqui é o dos módulos abertos. Toda mudança passa por
 * `toggleNode` do `@nandobfer/perfix` — o mesmo helper do servidor, que também marca a folha
 * `view` do grupo quando uma ação filha é marcada.
 */
export function PermissionTree({ selected, onChange, readOnly = false, searchable = true, className, nodes, hiddenCount = 0 }: PermissionTreeProps) {
    const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set())
    const [query, setQuery] = useState("")

    // Perfil com `"*"` concede tudo, inclusive permissões futuras: editar folha a folha
    // destruiria o coringa no primeiro clique — então o modo é leitura, com aviso.
    const isWildcard = selected.has(WILDCARD)
    const locked = readOnly || isWildcard

    const isSearching = query.trim().length > 0

    const modules = useMemo(
        () => filterPermissionNodes((nodes ?? PERMISSION_TREE) as unknown as readonly PermissionNodeDef[], query).filter(isBranch),
        [query, nodes],
    )

    const handleToggle = (node: PermissionNodeDef, next: boolean) => {
        if (locked) return
        onChange(toggleNode(catalog, node, selected, next))
    }

    const setExpanded = (id: string, next: boolean) => {
        setExpandedIds((current) => {
            const out = new Set(current)
            if (next) out.add(id)
            else out.delete(id)
            return out
        })
    }

    return (
        <div className={cn("flex flex-col gap-3", className)}>
            {isWildcard && (
                <Alert appearance="danger">
                    Este perfil concede <strong>todas as permissões</strong>, inclusive as adicionadas no futuro.
                </Alert>
            )}

            {hiddenCount > 0 && (
                <Alert appearance="information">
                    Este perfil tem {hiddenCount} {hiddenCount === 1 ? "permissão que você não possui" : "permissões que você não possui"}; {hiddenCount === 1 ? "ela será mantida" : "elas serão mantidas"} ao salvar.
                </Alert>
            )}

            {searchable && (
                <Search label="Buscar permissão" value={query} onValueChange={setQuery} placeholder="Buscar permissão..." />
            )}

            {/* Bloco comum, NÃO `flex flex-col` com teto de altura: a coluna flex encolheria os cartões. */}
            <div className="space-y-2">
                {modules.length === 0 ? (
                    <p className="py-6 text-center text-sm text-subtlest">Nenhuma permissão encontrada.</p>
                ) : (
                    modules.map((module) => (
                        <PermissionModuleCard
                            key={module.id}
                            module={module}
                            selected={selected}
                            onToggle={handleToggle}
                            // Buscando, tudo que sobrou do filtro é relevante: abre todos os módulos.
                            expanded={isSearching || expandedIds.has(module.id)}
                            onExpandedChange={(next) => setExpanded(module.id, next)}
                            readOnly={locked}
                        />
                    ))
                )}
            </div>
        </div>
    )
}

function isBranch(node: PermissionNodeDef): node is PermissionBranchDef {
    return !isPermissionLeaf(node)
}
