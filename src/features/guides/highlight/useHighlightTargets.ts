"use client"

import { useLayoutEffect, useMemo, useState } from "react"
import { useReducedMotion } from "framer-motion"
import { observeStructure, resolveTarget, type TargetResolution } from "./resolve-target"

export interface HighlightRect {
    top: number
    left: number
    width: number
    height: number
}

export interface HighlightItem {
    id: string
    /** Ordem do realce (1, 2…), a do passo. */
    order: number
    state: TargetResolution["state"]
    rect: HighlightRect | null
}

/** Alvo ausente ou no abridor: a busca é refeita a cada ~0,5 s, além das mudanças estruturais. */
const RETRY_MS = 500

const rectOf = (element: HTMLElement): HighlightRect => {
    const rect = element.getBoundingClientRect()
    return { top: rect.top, left: rect.left, width: rect.width, height: rect.height }
}

function toItems(resolutions: readonly TargetResolution[]): HighlightItem[] {
    return resolutions.map((resolution, index) => ({ id: resolution.id, order: index + 1, state: resolution.state, rect: resolution.state === "missing" ? null : rectOf(resolution.element) }))
}

const sameItems = (a: HighlightItem[], b: HighlightItem[]) =>
    a.length === b.length &&
    a.every((item, index) => {
        const other = b[index]!
        return item.id === other.id && item.state === other.state && item.rect?.top === other.rect?.top && item.rect?.left === other.rect?.left && item.rect?.width === other.rect?.width && item.rect?.height === other.rect?.height
    })

/** O elemento guardado saiu da tela (removido ou sem área): é hora de buscar de novo. */
const stale = (resolution: TargetResolution) => {
    if (resolution.state === "missing") return false
    if (!resolution.element.isConnected) return true
    const rect = resolution.element.getBoundingClientRect()
    return rect.width === 0 && rect.height === 0
}

/**
 * Acompanha os alvos de um realce (ZC-24) em duas tarefas separadas:
 * - **posição**: enquanto há alvos, um laço de quadros relê o retângulo dos elementos já encontrados (até 5) e só
 *   atualiza o estado quando algo mudou — pega rolagem, resize, deslocamentos sem mudança no DOM e a rolagem suave;
 * - **qual elemento**: a busca (alvo ou abridor) é refeita só por mudança estrutural (`observeStructure`, sem `style`
 *   nem `class`), quando o elemento guardado some, e de tempos em tempos para alvo ausente ou no abridor.
 * Nunca cancela e remarca a medição a cada mudança: com animações infinitas na tela (halo do botão do assistente,
 * pulso do próprio realce) isso impedia a medição para sempre. Os itens da primeira busca são gravados antes da
 * pintura, então o contorno e a âncora do painel aparecem no mesmo quadro do passo. Ao mudar os alvos, rola
 * suavemente até o primeiro encontrado (sem animação com movimento reduzido). Nada disso intercepta clique,
 * rolagem ou foco.
 */
export function useHighlightTargets(ids: readonly string[], enabled = true): HighlightItem[] {
    const key = ids.join("|")
    const stableIds = useMemo(() => (key ? key.split("|") : []), [key])
    const reduceMotion = useReducedMotion() ?? false
    const [items, setItems] = useState<HighlightItem[]>([])

    useLayoutEffect(() => {
        if (!enabled || stableIds.length === 0) return
        const resolveAll = () => stableIds.map((id) => resolveTarget(id))
        let resolutions = resolveAll()
        let resolveQueued = false
        let lastResolve = Date.now()
        let frame = 0
        const publish = () => {
            const next = toItems(resolutions)
            setItems((current) => (sameItems(current, next) ? current : next))
        }
        // Primeira busca já desenhada (antes da pintura): o laço abaixo só acompanha.
        publish()
        const target = resolutions.find((resolution) => resolution.state !== "missing")
        if (target) target.element.scrollIntoView?.({ behavior: reduceMotion ? "auto" : "smooth", block: "center", inline: "nearest" })

        const tick = () => {
            const now = Date.now()
            const retry = resolutions.some((resolution) => resolution.state !== "found") && now - lastResolve >= RETRY_MS
            if (resolveQueued || retry || resolutions.some(stale)) {
                resolveQueued = false
                lastResolve = now
                resolutions = resolveAll()
            }
            publish()
            frame = requestAnimationFrame(tick)
        }
        frame = requestAnimationFrame(tick)
        // Só marca a busca para o próximo quadro; nunca cancela o quadro já marcado.
        const stop = observeStructure(() => {
            resolveQueued = true
        })
        return () => {
            cancelAnimationFrame(frame)
            stop()
        }
    }, [enabled, stableIds, reduceMotion])

    // Só os itens dos alvos atuais (ao trocar de passo, os anteriores somem no mesmo quadro).
    return useMemo(() => (enabled ? items.filter((item) => stableIds[item.order - 1] === item.id) : []), [enabled, items, stableIds])
}
