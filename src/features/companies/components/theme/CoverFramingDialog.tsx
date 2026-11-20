"use client"

import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react"
import { Button } from "@/components/zaturno/button"
import { Modal } from "@/components/zaturno/modal"
import type { CoverFocus } from "../../schemas"

interface CoverFramingDialogProps {
    open: boolean
    imageUrl: string | null
    initial: CoverFocus
    saving: boolean
    onCancel: () => void
    onSave: (focus: CoverFocus) => void
}

const clamp = (value: number) => Math.min(100, Math.max(0, Math.round(value)))
const STEP = 5

/**
 * "Ajustar enquadramento" da capa (#189): a imagem cobre a moldura 3:1 e a pessoa arrasta (ou usa as setas) para
 * escolher a parte que aparece no cartão. O ponto vira o `object-position` (%) salvo com a capa.
 */
export function CoverFramingDialog({ open, imageUrl, initial, saving, onCancel, onSave }: CoverFramingDialogProps) {
    const [focus, setFocus] = useState(initial)
    const frameRef = useRef<HTMLDivElement>(null)
    const imageRef = useRef<HTMLImageElement>(null)
    const drag = useRef<{ x: number; y: number; focus: CoverFocus } | null>(null)

    // Quanto a imagem sobra na moldura em cada eixo (object-cover): o arrasto anda na proporção dessa sobra.
    const overflow = () => {
        const frame = frameRef.current
        const image = imageRef.current
        if (!frame || !image?.naturalWidth) return { x: 0, y: 0 }
        const scale = Math.max(frame.clientWidth / image.naturalWidth, frame.clientHeight / image.naturalHeight)
        return { x: image.naturalWidth * scale - frame.clientWidth, y: image.naturalHeight * scale - frame.clientHeight }
    }

    const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
        event.currentTarget.setPointerCapture(event.pointerId)
        drag.current = { x: event.clientX, y: event.clientY, focus }
    }
    const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
        if (!drag.current) return
        const extra = overflow()
        const start = drag.current
        // Arrastar a imagem para a direita mostra o lado esquerdo dela.
        setFocus({
            focoX: extra.x > 0 ? clamp(start.focus.focoX - ((event.clientX - start.x) / extra.x) * 100) : start.focus.focoX,
            focoY: extra.y > 0 ? clamp(start.focus.focoY - ((event.clientY - start.y) / extra.y) * 100) : start.focus.focoY,
        })
    }
    const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
        const moves: Record<string, Partial<CoverFocus>> = {
            ArrowLeft: { focoX: focus.focoX + STEP },
            ArrowRight: { focoX: focus.focoX - STEP },
            ArrowUp: { focoY: focus.focoY + STEP },
            ArrowDown: { focoY: focus.focoY - STEP },
        }
        const move = moves[event.key]
        if (!move) return
        event.preventDefault()
        setFocus((current) => ({ focoX: clamp(move.focoX ?? current.focoX), focoY: clamp(move.focoY ?? current.focoY) }))
    }

    return (
        <Modal
            open={open}
            onOpenChange={(next) => !next && !saving && onCancel()}
            title="Ajustar enquadramento"
            description="Arraste a imagem para escolher a parte que aparece no cartão."
            size="lg"
            footer={
                <>
                    <Button onClick={onCancel} disabled={saving}>
                        Cancelar
                    </Button>
                    <Button appearance="primary" onClick={() => onSave(focus)} isLoading={saving}>
                        Salvar enquadramento
                    </Button>
                </>
            }
        >
            <div
                ref={frameRef}
                role="slider"
                tabIndex={0}
                aria-label="Enquadramento da capa"
                aria-valuetext={`${focus.focoX}% na horizontal, ${focus.focoY}% na vertical`}
                aria-valuenow={focus.focoX}
                aria-valuemin={0}
                aria-valuemax={100}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={() => (drag.current = null)}
                onPointerCancel={() => (drag.current = null)}
                onKeyDown={onKeyDown}
                className="relative my-1 aspect-[3/1] w-full cursor-grab touch-none select-none overflow-hidden rounded-lg border border-default bg-neutral active:cursor-grabbing focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focused"
            >
                {imageUrl && (
                    // eslint-disable-next-line @next/next/no-img-element -- prévia local (blob) ou URL assinada do storage
                    <img
                        ref={imageRef}
                        src={imageUrl}
                        alt=""
                        draggable={false}
                        style={{ objectPosition: `${focus.focoX}% ${focus.focoY}%` }}
                        className="pointer-events-none h-full w-full object-cover"
                    />
                )}
            </div>
        </Modal>
    )
}
