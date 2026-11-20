"use client"

import { useId, useMemo, useState, type KeyboardEvent, type ReactElement, type ReactNode } from "react"
import Fuse, { type FuseOptionKey } from "fuse.js"
import { AnimatePresence, motion } from "framer-motion"
import { Loader2, Search } from "lucide-react"
import { Popover } from "radix-ui"
import { cn } from "@/lib/zaturno/utils"

const MAX_VISIBLE = 100

export interface SearchPickerProps<T> {
    /** Elemento que abre a busca (botão ou campo); recebe o estado aberto/fechado do popover. */
    trigger: ReactElement
    items: readonly T[]
    getKey: (item: T) => string
    /** Conteúdo da opção (foto, nome, preço...). */
    renderItem: (item: T) => ReactNode
    onPick: (item: T) => void
    /**
     * Busca LOCAL (fuse.js, tolera erro de digitação) nestes campos. Sem `searchKeys`, a lista não é
     * filtrada aqui: use `onSearchChange` para buscar no servidor.
     */
    searchKeys?: FuseOptionKey<T>[]
    /** Filtro local próprio (ex.: trecho sem acento), no lugar da busca tolerante do fuse.js. */
    filterItems?: (items: readonly T[], term: string) => T[]
    onSearchChange?: (term: string) => void
    onOpenChange?: (open: boolean) => void
    /** Motivo do bloqueio (vira dica da opção) ou `false` quando a opção pode ser escolhida. */
    disabledReason?: (item: T) => string | false
    loading?: boolean
    fetching?: boolean
    disabled?: boolean
    placeholder?: string
    searchLabel: string
    listLabel: string
    emptyText: string
    emptySearchText: string
    loadingText?: string
    align?: "start" | "center" | "end"
    /** Popover na largura do gatilho (campo de largura total) em vez de largura fixa. */
    matchTriggerWidth?: boolean
    /** Conteúdo fixo abaixo da lista (ex.: link "Ver todas"). */
    footer?: ReactNode
    /** Classe do popover (largura). */
    contentClassName?: string
    /** Popover dentro de `Dialog`: sem `modal`, o Dialog bloqueia a rolagem da lista pela roda do mouse. */
    modal?: boolean
    /**
     * Agrupa as opções: o título do grupo aparece antes dos itens dele, na ordem em que os grupos
     * aparecem em `items`. Grupo sem resultado na busca some.
     */
    groupOf?: (item: T) => string
    /**
     * `id` da área que a lista não pode ultrapassar (ex.: "main-content", para nunca cobrir o menu
     * lateral). Sem espaço, a lista desliza para dentro dela e, abaixo, abre para cima.
     */
    boundaryId?: string
}

/** Ordena os encontrados pelos grupos (na ordem em que aparecem em `items`), mantendo a ordem dentro de cada grupo. */
function groupInOrder<T>(items: readonly T[], found: T[], groupOf: (item: T) => string): T[] {
    const order = new Map<string, number>()
    for (const item of items) if (!order.has(groupOf(item))) order.set(groupOf(item), order.size)
    return found.map((item, index) => ({ item, index })).sort((a, b) => (order.get(groupOf(a.item)) ?? 0) - (order.get(groupOf(b.item)) ?? 0) || a.index - b.index).map(({ item }) => item)
}

/**
 * Busca com lista em popover para escolher UM item de uma lista grande (produto, oferta, item da
 * oferta): campo de busca, opções ricas com entrada/saída animadas, ↑/↓ + Enter para escolher e
 * Esc para fechar. Fecha e limpa a busca ao escolher.
 */
export function SearchPicker<T>({
    trigger,
    items,
    getKey,
    renderItem,
    onPick,
    searchKeys,
    filterItems,
    onSearchChange,
    onOpenChange,
    disabledReason,
    loading,
    fetching,
    disabled,
    placeholder = "Buscar...",
    searchLabel,
    listLabel,
    emptyText,
    emptySearchText,
    loadingText = "Carregando…",
    align = "start",
    matchTriggerWidth,
    footer,
    contentClassName,
    modal,
    groupOf,
    boundaryId,
}: SearchPickerProps<T>) {
    const listId = useId()
    const [open, setOpen] = useState(false)
    const [term, setTerm] = useState("")
    const [active, setActive] = useState(-1)
    const fuse = useMemo(() => (searchKeys ? new Fuse([...items], { keys: searchKeys, threshold: 0.35, ignoreLocation: true }) : null), [items, searchKeys])
    const query = term.trim()
    const visible = useMemo(() => {
        const found = filterItems ? filterItems(items, query) : fuse && query ? fuse.search(query).map((result) => result.item) : [...items]
        return (groupOf ? groupInOrder(items, found, groupOf) : found).slice(0, MAX_VISIBLE)
    }, [filterItems, fuse, groupOf, items, query])

    const changeTerm = (next: string) => {
        setTerm(next)
        setActive(-1)
        onSearchChange?.(next)
    }
    const changeOpen = (next: boolean) => {
        setOpen(next)
        setActive(-1)
        if (!next) changeTerm("")
        onOpenChange?.(next)
    }
    const pick = (item: T) => {
        if (disabledReason?.(item)) return
        onPick(item)
        changeOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault()
            if (visible.length === 0) return
            const step = event.key === "ArrowDown" ? 1 : -1
            setActive((current) => (current + step + visible.length) % visible.length)
        } else if (event.key === "Enter") {
            event.preventDefault()
            const item = visible[active] ?? (visible.length === 1 ? visible[0] : undefined)
            if (item) pick(item)
        }
    }
    const optionDomId = (index: number) => `${listId}-opt-${index}`

    return (
        <Popover.Root open={open} onOpenChange={changeOpen} modal={modal}>
            <Popover.Trigger asChild disabled={disabled}>
                {trigger}
            </Popover.Trigger>
            <AnimatePresence>
                {open && (
                    <Popover.Portal forceMount>
                        <Popover.Content
                            forceMount
                            asChild
                            align={align}
                            sideOffset={4}
                            // `open` só fica true no cliente (começa fechada também no servidor): `document` existe.
                            collisionBoundary={boundaryId ? document.getElementById(boundaryId) : undefined}
                            collisionPadding={boundaryId ? 8 : undefined}>
                            <motion.div
                                initial={{ opacity: 0, scale: 0.95 }}
                                animate={{ opacity: 1, scale: 1, transition: { duration: 0.2, ease: [0, 0, 0.2, 1] } }}
                                exit={{ opacity: 0, transition: { duration: 0.1 } }}
                                className={cn(
                                    "z-popover rounded-md border border-default bg-surface-overlay text-default shadow-overlay outline-none",
                                    matchTriggerWidth ? "w-[var(--radix-popover-trigger-width)] min-w-[min(420px,calc(100vw-2rem))]" : "w-[min(420px,calc(100vw-2rem))]",
                                    contentClassName,
                                )}>
                                <div className="flex items-center gap-2 border-b border-default px-3">
                                    <Search className="size-icon-sm shrink-0 text-icon-subtle" aria-hidden />
                                    <input
                                        value={term}
                                        onChange={(event) => changeTerm(event.target.value)}
                                        onKeyDown={onKeyDown}
                                        placeholder={placeholder}
                                        className="h-9 w-full min-w-0 bg-transparent py-1 text-body-large outline-none placeholder:text-subtlest sm:text-body"
                                        aria-label={searchLabel}
                                        aria-controls={listId}
                                        aria-activedescendant={active >= 0 ? optionDomId(active) : undefined}
                                        autoFocus
                                    />
                                    {fetching && <Loader2 className="size-icon-sm shrink-0 animate-spin text-icon-subtle" aria-hidden />}
                                </div>
                                <ul id={listId} className="max-h-72 overflow-y-auto p-1" role="listbox" aria-label={listLabel}>
                                    <AnimatePresence initial={false}>
                                        {visible.flatMap((item, index) => {
                                            const reason = disabledReason?.(item) || undefined
                                            const group = groupOf?.(item)
                                            const header =
                                                group !== undefined && (index === 0 || groupOf!(visible[index - 1]!) !== group) ? (
                                                    <motion.li key={`group:${group}`} role="presentation" layout="position" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.12 }} className="px-2 pb-1 pt-2 text-xs font-medium text-subtlest">
                                                        {group}
                                                    </motion.li>
                                                ) : null
                                            return [
                                                header,
                                                <motion.li key={getKey(item)} layout="position" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.12 }}>
                                                    <button
                                                        type="button"
                                                        id={optionDomId(index)}
                                                        role="option"
                                                        aria-selected={index === active}
                                                        aria-disabled={reason ? true : undefined}
                                                        disabled={Boolean(reason)}
                                                        title={reason}
                                                        onMouseEnter={() => setActive(index)}
                                                        onClick={() => pick(item)}
                                                        className={cn(
                                                            "flex w-full items-center gap-3 rounded-sm px-2 py-1.5 text-left text-sm hover:bg-neutral",
                                                            index === active && "bg-neutral",
                                                            reason && "cursor-not-allowed opacity-50 hover:bg-transparent",
                                                        )}
                                                    >
                                                        {renderItem(item)}
                                                    </button>
                                                </motion.li>,
                                            ].filter(Boolean)
                                        })}
                                    </AnimatePresence>
                                    {!loading && visible.length === 0 && <li className="px-2 py-6 text-center text-sm text-subtlest">{query ? emptySearchText : emptyText}</li>}
                                    {loading && <li className="px-2 py-6 text-center text-sm text-subtlest">{loadingText}</li>}
                                </ul>
                                {footer && <div className="border-t border-default p-1">{footer}</div>}
                            </motion.div>
                        </Popover.Content>
                    </Popover.Portal>
                )}
            </AnimatePresence>
        </Popover.Root>
    )
}
