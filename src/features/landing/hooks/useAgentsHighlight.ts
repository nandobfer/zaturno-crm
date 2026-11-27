"use client"

import { useCallback, useState, useSyncExternalStore } from "react"
import type { AgentsHighlightConfig } from "../agents-highlight-schema"
import { browserSeenStorages, markAgentsHighlightSeen, readAgentsHighlightSeen } from "../utils/agents-highlight"

export interface AgentsHighlightState {
    config: AgentsHighlightConfig
    /** Ligado, já lido o "já vi" no navegador e ainda sem a regra de parar ter valido. */
    show: boolean
    /** O visitante abriu o menu "Agentes" (no topo ou no menu do celular). */
    onOpened: () => void
}

/**
 * Estado do destaque do botão "Agentes" (ZC-61), dividido entre o topo do computador e o botão do menu do celular.
 * O "já vi" só é lido depois que a página carrega (o servidor e o navegador desenham o mesmo HTML). Na prévia do
 * editor o "já vi" é ignorado, para o efeito sempre aparecer.
 */
export function useAgentsHighlight(config: AgentsHighlightConfig, { preview = false }: { preview?: boolean } = {}): AgentsHighlightState {
    const [stopped, setStopped] = useState(false)
    const { ativo, aposAbrir } = config
    // O "já vi" só existe no navegador: no servidor (e na hidratação) é `null` e nada aparece.
    const seen = useSyncExternalStore(
        subscribeNothing,
        () => !preview && readAgentsHighlightSeen(aposAbrir, browserSeenStorages()),
        () => null,
    )

    const onOpened = useCallback(() => {
        if (preview || aposAbrir === "continua") return
        setStopped(true)
        markAgentsHighlightSeen(aposAbrir, browserSeenStorages())
    }, [preview, aposAbrir])

    return { config, show: ativo && seen === false && !stopped, onOpened }
}

const subscribeNothing = () => () => {}

const subscribeVisibility = (onChange: () => void) => {
    document.addEventListener("visibilitychange", onChange)
    return () => document.removeEventListener("visibilitychange", onChange)
}

/** A aba está visível? Com a aba escondida a animação do destaque para. */
export function usePageVisible(): boolean {
    return useSyncExternalStore(
        subscribeVisibility,
        () => !document.hidden,
        () => true,
    )
}
