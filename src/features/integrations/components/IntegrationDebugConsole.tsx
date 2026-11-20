"use client"

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { PlugZap, RefreshCw } from "lucide-react"
import { IconButton } from "@/components/zaturno/button"
import { Tooltip } from "@/components/zaturno/tooltip"
import { cn } from "@/lib/zaturno/utils"
import { IconAction } from "./IconAction"
import { getIntegrationDef, type IntegrationId } from "@/lib/integrations/catalog"
import { formatLogLine, type IntegrationLogLine } from "@/lib/integrations/log-format"
import { useIntegrationDebugLogs, type DebugStreamMode } from "../hooks/useIntegrationDebugLogs"
import { useIntegrationTestStream } from "../hooks/useIntegrationTestStream"
import { DebugSearchBar } from "./DebugSearchBar"
import {
    IntegrationConsole,
    SEARCH_HIGHLIGHT_LIMIT,
    type ConsoleSearchResults,
    type IntegrationConsoleHandle,
    type SearchDirection,
} from "./IntegrationConsole"

interface IntegrationDebugConsoleProps {
    integrationId: IntegrationId
    /** Título à esquerda da barra (uma linha); os controles ficam à direita, alinhados a ele. */
    title: ReactNode
    /** Texto auxiliar em linha própria, abaixo da barra. */
    description?: ReactNode
    /** Ações extras após o Atualizar (ex.: Fechar do modal). */
    actions?: ReactNode
    className?: string
    consoleClassName?: string
    /** Estado de maximização (controlado pelo pai, que sabe qual elemento maximizar). */
    maximized?: boolean
    /** Sem ele, o botão Maximizar não aparece. */
    onMaximizedChange?: (maximized: boolean) => void
}

export function RealtimeIndicator({ mode }: { mode: DebugStreamMode }) {
    const live = mode === "realtime"
    return (
        <Tooltip content={live ? "Novos eventos aparecem automaticamente" : "Tempo real indisponível: use Atualizar para buscar novos eventos"}>
            <motion.span
                key={mode}
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                className={cn(
                    "flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium",
                    live ? "bg-success text-success" : "bg-neutral text-subtle",
                )}
                tabIndex={0}
            >
                <span className="relative flex h-2 w-2">
                    {live && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success-bold opacity-75" />}
                    <span className={cn("relative inline-flex h-2 w-2 rounded-full", live ? "bg-success-bold" : "bg-neutral-bold")} />
                </span>
                {live ? "Tempo real" : "Sem tempo real"}
            </motion.span>
        </Tooltip>
    )
}

/** Espera a gravação em lote dos últimos eventos de debug antes de buscar sem Pusher. */
export const TEST_REFRESH_DELAY_MS = 800

/**
 * Terminal com os logs de debug da integração. Barra superior: título à esquerda; à direita,
 * o indicador de tempo real, Testar conexão e Atualizar (busca os eventos gravados desde o
 * último recebido — funciona com ou sem Pusher).
 *
 * O teste roda no próprio terminal, sem modal: com o debug ligado, cada etapa do teste já é
 * gravada como evento de debug (`[teste] ...`), então as linhas chegam pelo mesmo fluxo dos
 * demais eventos. Os eventos do stream são ignorados aqui para não duplicar; ao terminar,
 * busca o que faltar (sem Pusher é a única via).
 */
export function IntegrationDebugConsole({
    integrationId,
    title,
    description,
    actions,
    className,
    consoleClassName,
    maximized = false,
    onMaximizedChange,
}: IntegrationDebugConsoleProps) {
    const def = getIntegrationDef(integrationId)
    const consoleRef = useRef<IntegrationConsoleHandle>(null)
    const [searchResults, setSearchResults] = useState<ConsoleSearchResults | null>(null)

    const search = useCallback((term: string, direction: SearchDirection) => {
        const found = consoleRef.current?.search(term, direction)
        // Sem ocorrência o addon pode não emitir evento: garante o "0/0".
        if (found === false) setSearchResults({ index: -1, count: 0 })
    }, [])
    const clearSearch = useCallback(() => {
        consoleRef.current?.clearSearch()
        setSearchResults(null)
    }, [])

    const onLines = useCallback(
        (lines: IntegrationLogLine[], reset: boolean) => {
            if (reset) consoleRef.current?.clear()
            consoleRef.current?.writeLines(lines.map((line) => formatLogLine(line, { tag: def.name.toUpperCase() })))
        },
        [def.name],
    )

    const { mode, loading, error, refresh } = useIntegrationDebugLogs(integrationId, { enabled: true, onLines })

    const refreshRef = useRef(refresh)
    useEffect(() => {
        refreshRef.current = refresh
    })
    const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
    useEffect(() => () => {
        if (refreshTimer.current) clearTimeout(refreshTimer.current)
    }, [])

    const ignoreStreamEvent = useCallback(() => {}, [])
    const { state: testState, start: startTest } = useIntegrationTestStream(integrationId, ignoreStreamEvent)
    const testing = testState === "running"

    const runTest = useCallback(async () => {
        await startTest()
        if (refreshTimer.current) clearTimeout(refreshTimer.current)
        refreshTimer.current = setTimeout(() => void refreshRef.current(), TEST_REFRESH_DELAY_MS)
    }, [startTest])

    return (
        <div className={cn("flex min-h-0 flex-col gap-3", className)}>
            <div className="flex items-center justify-between gap-3">
                <div className="min-w-0 truncate">{title}</div>
                <div className="flex shrink-0 items-center gap-1.5">
                    <RealtimeIndicator mode={mode} />
                    <IconAction
                        label="Testar conexão"
                        tooltip={testing ? "Testando conexão..." : "Testar conexão"}
                        onClick={() => void runTest()}
                        disabled={testing}
                        icon={
                            <motion.span
                                className="flex"
                                animate={testing ? { rotate: 360 } : { rotate: 0 }}
                                transition={testing ? { repeat: Infinity, duration: 1, ease: "linear" } : { duration: 0.2 }}
                            >
                                <PlugZap className="size-4" aria-hidden />
                            </motion.span>
                        }
                    />
                    <IconAction
                        label="Atualizar"
                        onClick={() => void refresh()}
                        disabled={loading}
                        icon={<RefreshCw className={cn("size-4", loading && "animate-spin")} aria-hidden />}
                    />
                    {onMaximizedChange && (
                        <IconButton
                            size="sm"
                            icon={maximized ? "minimize-2" : "maximize-2"}
                            label={maximized ? "Restaurar" : "Maximizar"}
                            onClick={() => onMaximizedChange(!maximized)}
                            isSelected={maximized}
                        />
                    )}
                    {actions}
                </div>
            </div>
            {description && <div className="-mt-1.5 text-sm text-subtle">{description}</div>}
            <AnimatePresence>
                {error && (
                    <motion.p
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        exit={{ opacity: 0, height: 0 }}
                        className="text-xs text-danger"
                    >
                        {error}
                    </motion.p>
                )}
            </AnimatePresence>
            <DebugSearchBar
                onSearch={search}
                onClear={clearSearch}
                results={searchResults}
                highlightLimit={SEARCH_HIGHLIGHT_LIMIT}
            />
            <IntegrationConsole
                ref={consoleRef}
                className={cn("min-h-[320px] flex-1", consoleClassName)}
                placeholder="Aguardando eventos de debug..."
                onSearchResults={setSearchResults}
            />
        </div>
    )
}
