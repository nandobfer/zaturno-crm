"use client"

import type { ReactNode, SyntheticEvent } from "react"
import { cn } from "@/lib/utils"
import type { CustomFieldDto, CustomFieldValue } from "../types"
import { customFieldLink, type CustomFieldLink } from "../utils/link"

const stop = (event: SyntheticEvent) => event.stopPropagation()

/**
 * Eventos que não podem chegar ao card ou à linha que contém o link: o clique e o Enter abririam a ficha, e
 * `mousedown`/`pointerdown`/`touchstart`/`keydown` são os gatilhos do arraste do dnd-kit no card do funil.
 */
export const stopRowEvents = { onClick: stop, onMouseDown: stop, onPointerDown: stop, onTouchStart: stop, onKeyDown: stop } as const

/** Link de um valor de campo personalizado (ZC-68): abre em nova guia, com o valor gravado como rótulo. */
export function CustomFieldValueLink({ link, className }: { link: CustomFieldLink; className?: string }) {
    return (
        <a
            href={link.href}
            target="_blank"
            rel="noopener noreferrer"
            draggable={false}
            {...stopRowEvents}
            className={cn("rounded-sm text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", className)}
        >
            {link.texto}
            <span className="sr-only"> (abre em nova guia)</span>
        </a>
    )
}

/** Valor de um campo: o link quando o valor de um campo Texto é um site; senão, o texto formatado como hoje. */
export function CustomFieldText({ def, value, text, className }: { def: Pick<CustomFieldDto, "tipo">; value: CustomFieldValue | undefined; text: ReactNode; className?: string }) {
    const link = customFieldLink(def, value)
    return link ? <CustomFieldValueLink link={link} className={className} /> : <>{text}</>
}
