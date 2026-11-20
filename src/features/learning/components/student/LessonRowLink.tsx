"use client"

import type { ReactNode } from "react"
import Link from "next/link"
import { cn } from "@/lib/utils"
import { formatMmss } from "../../utils/chapters"
import { CourseCover } from "../CourseCover"

interface LessonRowLinkProps {
    href: string
    titulo: string
    capaUrl: string | null
    duracaoSegundos: number
    /** Linha de apoio abaixo do título (ex.: nome do curso). */
    subtitle?: ReactNode
    /** Descrição da aula abaixo do título (até 2 linhas). Só a tela do curso usa; as demais listas ficam compactas. */
    description?: string
    /** Selo de situação à direita. */
    badge?: ReactNode
    /** A aula aberta agora (marcada no menu da aula). */
    current?: boolean
}

/** Linha de aula com link: capa com a duração, título, apoio e situação. Usada em listas de aulas de todo o Aprender. */
export function LessonRowLink({ href, titulo, capaUrl, duracaoSegundos, subtitle, description, badge, current = false }: LessonRowLinkProps) {
    return (
        <Link
            href={href}
            aria-current={current ? "true" : undefined}
            className={cn(
                "flex items-center gap-3 rounded-lg border p-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2",
                current ? "border-brand bg-selected" : "border-default bg-surface-raised hover:bg-neutral-subtle-hovered",
            )}
        >
            <CourseCover url={capaUrl} badge={duracaoSegundos > 0 ? formatMmss(duracaoSegundos) : undefined} />
            <div className="min-w-0 flex-1">
                <p className="truncate text-body font-medium text-default">{titulo}</p>
                {subtitle && <p className="truncate text-body-small text-subtle">{subtitle}</p>}
                {description?.trim() && <p className="line-clamp-2 text-body-small text-subtle">{description}</p>}
            </div>
            {current && <span className="sr-only">Aula atual</span>}
            {badge}
        </Link>
    )
}
