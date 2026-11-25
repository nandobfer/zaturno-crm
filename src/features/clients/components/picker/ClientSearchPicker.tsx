"use client"

import { useEffect, useState, type ReactNode } from "react"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { listItem } from "@/components/motion/presets"
import { Button } from "@/components/zaturno/button"
import { Search } from "@/components/zaturno/search"
import { Skeleton } from "@/components/zaturno/skeleton"
import { cn } from "@/lib/utils"
import { useClients } from "../../hooks/useClients"
import type { ClientListItemDto } from "../../types"
import { formatDocument } from "../../utils/document"

interface ClientSearchPickerProps {
    onPick: (client: ClientListItemDto) => void
    /** Cliente escolhido (destacado, com `aria-pressed`). */
    selectedId?: string | null
    /** Rótulo à direita do item: ação ("Criar lead") ou o motivo de estar bloqueado. */
    trailing?: (client: ClientListItemDto, selected: boolean) => ReactNode
    /** Bloqueia o item (ex.: "Já no funil"); o motivo aparece em `trailing`. */
    isDisabled?: (client: ClientListItemDto) => boolean
    /** Trava a lista inteira (ex.: gravando). */
    pending?: boolean
    /** Texto quando a busca não encontra ninguém. */
    emptyText: string
    /** Ação no estado vazio (ex.: "+ Novo cliente"). */
    emptyAction?: ReactNode
    maxResults?: number
    debounceMs?: number
    placeholder?: string
    className?: string
}

/**
 * Busca de clientes da empresa no escopo de quem usa (razão social, fantasia, CNPJ/CPF, cidade ou celular),
 * compartilhada pelo Novo lead, pelo Vincular do Atendimento e pela Nova conversa: debounce, skeleton,
 * erro com tentar de novo e a lista animada no padrão (`listItem` + `layout="position"`).
 *
 * `contain-inline-size` + `min-w-0`: a razão social é texto livre e, mesmo cortada com `truncate`,
 * continua contando a largura inteira para o `min-content` dos ancestrais. Sem a contenção, um nome
 * longo alarga o `grid` do `DialogContent` — o diálogo passa da tela ou o container `overflow-hidden`
 * rola para o lado até o campo focado e esconde o começo dos campos. O seletor ocupa a largura que
 * o pai oferece e nunca a define.
 */
export function ClientSearchPicker({
    onPick,
    selectedId = null,
    trailing,
    isDisabled,
    pending = false,
    emptyText,
    emptyAction,
    maxResults = 10,
    debounceMs = 350,
    placeholder = "Buscar por razão social, CNPJ/CPF, cidade ou celular",
    className,
}: ClientSearchPickerProps) {
    const reduceMotion = useReducedMotion()
    const [term, setTerm] = useState("")
    const [busca, setBusca] = useState("")
    useEffect(() => {
        const timer = setTimeout(() => setBusca(term.trim()), debounceMs)
        return () => clearTimeout(timer)
    }, [term, debounceMs])
    const clients = useClients({ busca, filial: [], vendedor: [] })
    const results = (clients.data?.pages.flatMap((page) => page.items) ?? []).slice(0, maxResults)

    return (
        <div className={cn("min-w-0 space-y-3 contain-inline-size", className)}>
            <Search label="Buscar cliente" value={term} onValueChange={setTerm} placeholder={placeholder} autoFocus />
            <div className="max-h-72 min-h-24 overflow-y-auto rounded-md border">
                {clients.isLoading ? (
                    <div className="space-y-2 p-3" aria-busy="true">
                        <Skeleton shape="rect" height="2rem" />
                        <Skeleton shape="rect" height="2rem" />
                    </div>
                ) : clients.isError ? (
                    <div className="flex flex-col items-center gap-2 p-4 text-center text-sm text-muted-foreground">
                        Não foi possível carregar os clientes.
                        <Button size="sm" onClick={() => void clients.refetch()}>
                            Tentar novamente
                        </Button>
                    </div>
                ) : results.length === 0 ? (
                    <div className="flex flex-col items-center gap-2 p-4 text-center text-sm text-muted-foreground">
                        {emptyText}
                        {emptyAction}
                    </div>
                ) : (
                    <ul aria-label="Clientes">
                        <AnimatePresence initial={false} mode="popLayout">
                            {results.map((client) => {
                                const selected = selectedId === client.id
                                const detalhe = [formatDocument(client.documento), client.nomeFantasia, [client.cidade, client.uf].filter(Boolean).join("/")].filter(Boolean).join(" · ")
                                return (
                                    <motion.li
                                        key={client.id}
                                        layout={reduceMotion ? false : "position"}
                                        variants={listItem}
                                        initial="hidden"
                                        animate="visible"
                                        exit="exit"
                                        className="border-b last:border-b-0"
                                    >
                                        <button
                                            type="button"
                                            disabled={pending || Boolean(isDisabled?.(client))}
                                            aria-pressed={selected}
                                            onClick={() => onPick(client)}
                                            className={cn(
                                                "flex w-full items-center justify-between gap-3 px-3 py-2 text-left hover:bg-muted disabled:cursor-not-allowed disabled:opacity-60",
                                                selected && "bg-primary/10 hover:bg-primary/10",
                                            )}
                                        >
                                            <span className="min-w-0">
                                                <span className="block truncate text-sm font-medium" title={client.razaoSocial}>
                                                    {client.razaoSocial}
                                                </span>
                                                <span className="block truncate text-xs text-muted-foreground" title={detalhe}>
                                                    {detalhe}
                                                </span>
                                            </span>
                                            {trailing && <span className="shrink-0 text-xs font-semibold text-primary">{trailing(client, selected)}</span>}
                                        </button>
                                    </motion.li>
                                )
                            })}
                        </AnimatePresence>
                    </ul>
                )}
            </div>
        </div>
    )
}
