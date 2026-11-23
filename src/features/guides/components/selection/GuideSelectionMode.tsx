"use client"

import { useEffect, useMemo, useState } from "react"
import { useSearchParams } from "next/navigation"
import { createPortal } from "react-dom"
import { motion, useReducedMotion } from "framer-motion"
import { Check, MousePointerClick, X } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { guideTargetById, targetAppliesTo } from "../../catalog/targets"
import { GUIDE_SELECTION_PARAM } from "../../constants"
import { HighlightLayer } from "../../highlight/HighlightLayer"
import { useHighlightTargets } from "../../highlight/useHighlightTargets"
import { readSelectionRequest, sendSelectionResult } from "../../utils/selection-bridge"
import { useSelectionCapture } from "./useSelectionCapture"

/**
 * Modo de seleção do editor de guias (ZC-24), na tela real aberta numa aba nova: só os elementos IDENTIFICADOS da
 * rota (`data-guide`) acendem e podem ser escolhidos; o clique é capturado sem disparar a ação do elemento. A ordem
 * do clique é a do realce; Concluir devolve a lista ao editor.
 */
export function GuideSelectionMode() {
    const searchParams = useSearchParams()
    const nonce = searchParams?.get(GUIDE_SELECTION_PARAM) ?? null
    const request = useMemo(() => (nonce && typeof window !== "undefined" ? readSelectionRequest(nonce) : null), [nonce])
    if (!nonce || !request) return null
    return <SelectionToolbar nonce={nonce} rota={request.rota} passo={request.passo} initial={request.alvos} />
}

function SelectionToolbar({ nonce, rota, passo, initial }: { nonce: string; rota: string; passo: string; initial: string[] }) {
    const reduceMotion = useReducedMotion() ?? false
    const [selected, setSelected] = useState<string[]>(initial)
    const [finished, setFinished] = useState(false)
    const selectable = (id: string) => {
        const target = guideTargetById(id)
        return Boolean(target && targetAppliesTo(target, rota))
    }
    const hovered = useSelectionCapture(!finished, selectable, (id) => setSelected((current) => (current.includes(id) ? current.filter((item) => item !== id) : current.length >= 5 ? current : [...current, id])))
    const items = useHighlightTargets(selected, !finished)
    const hoverItems = useHighlightTargets(hovered && !selected.includes(hovered) ? [hovered] : [], !finished)

    useEffect(() => {
        document.documentElement.dataset.guideSelecting = finished ? undefined : "true"
        return () => {
            delete document.documentElement.dataset.guideSelecting
        }
    }, [finished])

    const finish = (alvos: string[] | null) => {
        setFinished(true)
        if (alvos) sendSelectionResult(nonce, alvos)
        toast.success(alvos ? "Seleção enviada ao editor. Pode fechar esta aba." : "Seleção cancelada.")
        window.close()
    }

    if (finished) return null
    return createPortal(
        <>
            <HighlightLayer items={items} testId="selection-layer" />
            <HighlightLayer items={hoverItems} testId="selection-hover" />
            <motion.div
                data-guide-toolbar=""
                data-guide-overlay=""
                role="region"
                aria-label="Modo de seleção do guia"
                initial={{ opacity: 0, y: reduceMotion ? 0 : -12 }}
                animate={{ opacity: 1, y: 0 }}
                className="fixed left-1/2 top-3 z-tooltip flex w-[min(640px,calc(100vw-24px))] -translate-x-1/2 flex-col gap-2 rounded-xl border bg-popover p-3 text-popover-foreground shadow-2xl"
            >
                <div className="flex items-center gap-2">
                    <MousePointerClick className="h-4 w-4 text-primary" aria-hidden />
                    <p className="min-w-0 flex-1 text-sm">
                        <span className="font-semibold">Modo de seleção</span>
                        {passo ? ` · ${passo}` : ""}: clique nos elementos que o passo destaca.
                    </p>
                    <Button type="button" size="sm" variant="ghost" onClick={() => finish(null)}>
                        <X className="h-4 w-4" aria-hidden />
                        Cancelar
                    </Button>
                    <Button type="button" size="sm" onClick={() => finish(selected)}>
                        <Check className="h-4 w-4" aria-hidden />
                        Concluir
                    </Button>
                </div>
                <ol className="flex flex-wrap gap-1.5" aria-label="Elementos escolhidos">
                    {selected.length === 0 && <li className="text-xs text-muted-foreground">Nenhum elemento escolhido.</li>}
                    {selected.map((id, index) => (
                        <li key={id} className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs text-primary">
                            <span className="font-semibold">{index + 1}</span>
                            {guideTargetById(id)?.caminho ?? id}
                            <button type="button" aria-label={`Tirar ${guideTargetById(id)?.caminho ?? id}`} onClick={() => setSelected((current) => current.filter((item) => item !== id))} className="rounded-full p-0.5 hover:bg-primary/20">
                                <X className="h-3 w-3" aria-hidden />
                            </button>
                        </li>
                    ))}
                </ol>
                {hovered && (
                    <p className="text-xs text-muted-foreground" aria-live="polite">
                        {selectable(hovered) ? guideTargetById(hovered)?.caminho : "Este elemento não é desta tela."}
                    </p>
                )}
            </motion.div>
        </>,
        document.body,
    )
}

