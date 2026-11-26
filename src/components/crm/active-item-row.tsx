"use client"

import type { MouseEvent, ReactNode } from "react"
import { motion } from "framer-motion"
import { IconButton } from "@/components/zaturno/button"
import { Lozenge } from "@/components/zaturno/lozenge"
import { cn } from "@/lib/zaturno/utils"

/** Altura de um card no skeleton das listas (mesma altura do card com nome e sublabel). */
export const ACTIVE_ITEM_ROW_SKELETON_HEIGHT = "62px"

interface ActiveItemRowProps {
    label: string
    sublabel?: ReactNode
    /** Item em uso: selo "Em uso", destaque e barra lateral. */
    active: boolean
    /** Rótulo acessível do card clicável, com o nome do item (ex.: "Usar a chave Pessoal"). */
    activateLabel: string
    activateDisabled?: boolean
    /** `false`: o card não é clicável (ex.: somente leitura). */
    activatable?: boolean
    onActivate: () => void
    /**
     * Lista com vários itens em uso (chaves de API): o card em uso também é clicável e o clique o tira
     * de uso. Sem ele, o item em uso não tem ação no card.
     */
    onDeactivate?: () => void
    /** Rótulo acessível do card em uso quando `onDeactivate` existe (ex.: "Tirar a chave Pessoal de uso"). */
    deactivateLabel?: string
    /** Sem ele, não há o botão de renomear. */
    onRename?: () => void
    /** Sem ele, não há o botão de remover. */
    onRemove?: () => void
    /** Selos ao lado do nome. */
    badges?: ReactNode
    /** Ações extras antes de renomear (ex.: substituir o segredo). */
    actions?: ReactNode
    /** Conteúdo no lugar da linha (ex.: o `InlineRenameField` durante a edição). */
    editing?: ReactNode
    /** Avisos abaixo da linha e diálogos do item. */
    children?: ReactNode
}

const stop = (event: MouseEvent) => event.stopPropagation()

/**
 * Card de uma lista com itens em uso (portado do Opex, ZC-53; chaves de API dos provedores de IA, várias
 * em uso com `onDeactivate`). O selo "Em uso" fica à direita do nome, compacto, sem mudar a altura da
 * linha do nome. O card inteiro alterna o uso: um `<button>` real cobre o card (Tab + Enter/Espaço
 * nativos) e as ações ficam numa camada acima dele, sem botão dentro de botão. As ações aparecem no
 * hover ou no foco do card (sempre visíveis em telas de toque) e continuam no DOM para o teclado.
 */
export function ActiveItemRow({ label, sublabel, active, activateLabel, activateDisabled, activatable = true, onActivate, onDeactivate, deactivateLabel, onRename, onRemove, badges, actions, editing, children }: ActiveItemRowProps) {
    const clickable = (!active || Boolean(onDeactivate)) && !editing && activatable
    const buttonLabel = active ? (deactivateLabel ?? activateLabel) : activateLabel
    const hasActions = Boolean(actions || onRename || onRemove)
    return (
        <motion.li
            layout="position"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.18 }}
            aria-busy={clickable && activateDisabled ? true : undefined}
            data-active={active ? "true" : undefined}
            className={cn(
                "group relative rounded-md border border-default bg-surface-raised px-150 py-150 transition-colors duration-fast ease-standard",
                active ? "border-brand bg-selected" : clickable && "hover:bg-neutral-subtle-hovered focus-within:border-brand",
                clickable && activateDisabled && "opacity-70",
            )}
        >
            {active ? <motion.span initial={{ scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ duration: 0.18 }} className="absolute inset-y-150 left-0 w-050 rounded-circle bg-brand-bold" aria-hidden /> : null}
            {clickable ? (
                <button
                    type="button"
                    aria-label={buttonLabel}
                    title={buttonLabel}
                    aria-pressed={onDeactivate ? active : undefined}
                    disabled={activateDisabled}
                    onClick={active ? onDeactivate : onActivate}
                    className="absolute inset-0 cursor-pointer rounded-[inherit] outline-none focus-visible:ring-1 focus-visible:ring-focused disabled:cursor-progress"
                />
            ) : null}
            {editing ?? (
                <div className="pointer-events-none relative flex flex-wrap items-center gap-100">
                    <span className="min-w-0 flex-1">
                        <span data-slot="item-title" className="flex min-h-250 min-w-0 items-center gap-075">
                            <span className="truncate text-body font-medium text-default">{label}</span>
                            {active ? (
                                <motion.span key="active" className="flex shrink-0" initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: 0.18 }}>
                                    <Lozenge appearance="success" icon="check">
                                        Em uso
                                    </Lozenge>
                                </motion.span>
                            ) : null}
                            {badges}
                        </span>
                        {sublabel ? <span className="block text-body-small text-subtle">{sublabel}</span> : null}
                    </span>
                    {hasActions ? (
                        <div
                            data-slot="item-actions"
                            onClick={stop}
                            className="pointer-events-auto relative flex items-center gap-050 opacity-0 transition-opacity duration-fast group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100"
                        >
                            {actions}
                            {onRename ? <IconButton icon="pencil" appearance="subtle" size="sm" label={`Renomear ${label}`} onClick={onRename} /> : null}
                            {onRemove ? <IconButton icon="trash-2" appearance="danger-subtle" size="sm" label={`Remover ${label}`} onClick={onRemove} /> : null}
                        </div>
                    ) : null}
                </div>
            )}
            <div className="pointer-events-none relative">{children}</div>
        </motion.li>
    )
}
