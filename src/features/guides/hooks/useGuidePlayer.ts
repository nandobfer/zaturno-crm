"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { usePathname } from "next/navigation"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { guideTargetById } from "../catalog/targets"
import { GUIDE_TARGET_WAIT_MS } from "../constants"
import { resolveTarget } from "../highlight/resolve-target"
import type { GuideRuntimeDto } from "../types"
import { firstShown, isStepShown, nextShown, previousShown, progressOf } from "../utils/guide-steps"
import { matchGuideRoute } from "../utils/route-match"
import { reportMissingTargets } from "./useGuideRuntime"

const resolvable = (id: string) => resolveTarget(id).state !== "missing"

function computeShown(guide: GuideRuntimeDto | null): boolean[] {
    return guide ? guide.conteudo.passos.map((step) => isStepShown(step, resolvable)) : []
}

const reported = new Set<string>()

/**
 * Tocador do guia (ZC-24): passo atual, passos exibidos (os marcados "pular" somem quando o elemento não está na tela
 * da pessoa; a lista se refaz quando o DOM muda), progresso, Avançar/Voltar e o aviso de elemento ausente — só
 * depois da espera curta em cada tela, só para elemento que a pessoa pode ver e uma vez por versão nesta aba.
 *
 * Fora da tela do guia (a pessoa navegou com ele aberto), os passos exibidos ficam como estavam na tela do guia e os
 * passos com elemento daquela tela mostram só o texto: nada é dado como ausente, exceto os elementos da moldura
 * (menu, botão do assistente), que valem em qualquer tela.
 */
export function useGuidePlayer(guide: GuideRuntimeDto | null, options: { preview?: boolean } = {}) {
    const { canAny } = usePermissions()
    const pathname = usePathname()
    const onRoute = Boolean(guide) && matchGuideRoute(pathname)?.padrao === guide?.rota
    // Estado inicial a partir do guia: quem usa remonta o tocador a cada guia aberto (chave da abertura).
    const [chosen, setIndex] = useState(0)
    const [shown, setShown] = useState<boolean[]>(() => computeShown(guide))
    const key = guide ? `${guide.id}:${guide.versao}` : ""
    // A espera curta vale por tela: ao chegar numa tela, o elemento ainda pode estar renderizando.
    const screenKey = `${key}|${pathname}`
    const [settledFor, setSettledFor] = useState<string | null>(null)
    const settled = settledFor === screenKey

    useEffect(() => {
        if (!guide) return
        let frame = 0
        const refresh = () => {
            if (!onRoute) return
            cancelAnimationFrame(frame)
            frame = requestAnimationFrame(() =>
                setShown((current) => {
                    const next = computeShown(guide)
                    return next.length === current.length && next.every((value, at) => value === current[at]) ? current : next
                }),
            )
        }
        refresh()
        const observer = !onRoute || typeof MutationObserver === "undefined" ? null : new MutationObserver(refresh)
        observer?.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden", "aria-hidden", "inert"] })
        const timer = setTimeout(() => {
            refresh()
            setSettledFor(screenKey)
        }, GUIDE_TARGET_WAIT_MS)
        return () => {
            cancelAnimationFrame(frame)
            observer?.disconnect()
            clearTimeout(timer)
        }
        // A chave (id + versão + tela) identifica o guia na tela; o objeto muda a cada consulta.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [screenKey, onRoute])

    // Passo escolhido que sumiu (marcado "pular" e sem elemento depois da espera): vale o próximo exibido.
    const index = settled && onRoute && shown[chosen] === false ? (nextShown(shown, chosen) ?? previousShown(shown, chosen) ?? chosen) : chosen
    const step = guide?.conteudo.passos[index] ?? null

    useEffect(() => {
        if (!guide || !step || !settled || options.preview || step.pularSemAlvo) return
        const missing = step.alvos.filter((id) => {
            const target = guideTargetById(id)
            if (!onRoute && !target?.rota.startsWith("shell")) return false
            if (target?.permissoes?.length && !canAny(target.permissoes)) return false
            return resolveTarget(id).state === "missing" && !reported.has(`${guide.id}:${guide.versao}:${id}`)
        })
        missing.forEach((id) => reported.add(`${guide.id}:${guide.versao}:${id}`))
        void reportMissingTargets(guide.id, guide.versao, missing)
    }, [guide, step, settled, onRoute, options.preview, canAny])

    const next = useCallback(() => setIndex(nextShown(shown, index) ?? index), [shown, index])
    const back = useCallback(() => setIndex(previousShown(shown, index) ?? index), [shown, index])
    const restart = useCallback(() => setIndex(firstShown(shown) ?? 0), [shown])

    return useMemo(
        () => ({
            index,
            step,
            progress: progressOf(shown, index),
            canBack: previousShown(shown, index) !== null,
            isLast: nextShown(shown, index) === null,
            next,
            back,
            restart,
        }),
        [index, step, shown, next, back, restart],
    )
}
