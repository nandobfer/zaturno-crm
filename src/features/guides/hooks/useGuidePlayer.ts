"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { guideTargetById } from "../catalog/targets"
import { GUIDE_TARGET_WAIT_MS } from "../constants"
import { resolveTarget } from "../highlight/resolve-target"
import type { GuideRuntimeDto } from "../types"
import { firstShown, isStepShown, nextShown, previousShown, progressOf } from "../utils/guide-steps"
import { reportMissingTargets } from "./useGuideRuntime"

const resolvable = (id: string) => resolveTarget(id).state !== "missing"

function computeShown(guide: GuideRuntimeDto | null): boolean[] {
    return guide ? guide.conteudo.passos.map((step) => isStepShown(step, resolvable)) : []
}

const reported = new Set<string>()

/**
 * Tocador do guia (ZC-24): passo atual, passos exibidos (os marcados "pular" somem quando o elemento não está na tela
 * da pessoa; a lista se refaz quando o DOM muda), progresso, Avançar/Voltar e o aviso de elemento ausente — só
 * depois da espera curta, só para elemento que a pessoa pode ver e uma vez por versão nesta aba.
 */
export function useGuidePlayer(guide: GuideRuntimeDto | null, options: { preview?: boolean } = {}) {
    const { canAny } = usePermissions()
    // Estado inicial a partir do guia: quem usa remonta o tocador a cada guia aberto (chave da abertura).
    const [chosen, setIndex] = useState(0)
    const [shown, setShown] = useState<boolean[]>(() => computeShown(guide))
    const [settled, setSettled] = useState(false)
    const key = guide ? `${guide.id}:${guide.versao}` : ""

    useEffect(() => {
        if (!guide) return
        let frame = 0
        const refresh = () => {
            cancelAnimationFrame(frame)
            frame = requestAnimationFrame(() =>
                setShown((current) => {
                    const next = computeShown(guide)
                    return next.length === current.length && next.every((value, at) => value === current[at]) ? current : next
                }),
            )
        }
        refresh()
        const observer = typeof MutationObserver === "undefined" ? null : new MutationObserver(refresh)
        observer?.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden", "aria-hidden", "inert"] })
        const timer = setTimeout(() => {
            refresh()
            setSettled(true)
        }, GUIDE_TARGET_WAIT_MS)
        return () => {
            cancelAnimationFrame(frame)
            observer?.disconnect()
            clearTimeout(timer)
        }
        // A chave (id + versão) identifica o guia; o objeto muda a cada consulta.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [key])

    // Passo escolhido que sumiu (marcado "pular" e sem elemento depois da espera): vale o próximo exibido.
    const index = settled && shown[chosen] === false ? (nextShown(shown, chosen) ?? previousShown(shown, chosen) ?? chosen) : chosen
    const step = guide?.conteudo.passos[index] ?? null

    useEffect(() => {
        if (!guide || !step || !settled || options.preview || step.pularSemAlvo) return
        const missing = step.alvos.filter((id) => {
            const permissions = guideTargetById(id)?.permissoes
            if (permissions?.length && !canAny(permissions)) return false
            return resolveTarget(id).state === "missing" && !reported.has(`${guide.id}:${guide.versao}:${id}`)
        })
        missing.forEach((id) => reported.add(`${guide.id}:${guide.versao}:${id}`))
        void reportMissingTargets(guide.id, guide.versao, missing)
    }, [guide, step, settled, options.preview, canAny])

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
