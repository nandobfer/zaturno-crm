"use client"

import { forwardRef } from "react"
import { Alert } from "@/components/zaturno/alert"
import type { LessonPublishPendency } from "../utils/publish-requirements"

/** "Para publicar, falta:" com a lista do que falta (a tela rola até aqui ao tentar publicar). */
export const LessonPublishPending = forwardRef<HTMLDivElement, { pending: LessonPublishPendency[] }>(function LessonPublishPending({ pending }, ref) {
    if (pending.length === 0) return null
    return (
        <div ref={ref} tabIndex={-1}>
            <Alert appearance="warning" title="Para publicar, falta:" isAnnounced>
                <ul className="m-0 list-disc pl-5">
                    {pending.map((item) => (
                        <li key={item.field}>{item.message}</li>
                    ))}
                </ul>
            </Alert>
        </div>
    )
})
