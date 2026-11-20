"use client"

import { useId } from "react"
import Link from "next/link"
import { motion } from "framer-motion"
import { Button } from "@/components/zaturno/button"
import { Card } from "@/components/zaturno/card"
import { fadeUp } from "@/components/motion/presets"
import type { StudentLessonRefDto } from "../../student-types"
import { formatMmss } from "../../utils/chapters"
import { CourseCover } from "../CourseCover"
import { CourseProgressBar } from "./CourseProgressBar"
import { lessonHref } from "./student-paths"

interface ContinueCardProps {
    kind: "continuar" | "comecar"
    aula: StudentLessonRefDto
}

const COPY = {
    continuar: { label: "Continue de onde parou", cta: "Continuar" },
    comecar: { label: "Comece por aqui", cta: "Começar a aprender" },
} as const

/**
 * Destaque do início: "Continue de onde parou" (aula em andamento, com o quanto já foi assistido) ou "Comece por aqui"
 * (primeira aula, sem barra). Capa 16:9 à esquerda (metade da largura) e o conteúdo à direita; no celular, empilhado.
 */
export function ContinueCard({ kind, aula }: ContinueCardProps) {
    const copy = COPY[kind]
    const labelId = useId()
    const href = lessonHref(aula.cursoSlug, aula.aulaId)
    const support = aula.duracaoSegundos > 0 ? `${aula.cursoTitulo} · ${formatMmss(aula.duracaoSegundos)}` : aula.cursoTitulo
    return (
        <motion.div variants={fadeUp} initial="hidden" animate="visible">
            <Card aria-labelledby={labelId}>
                <div className="grid items-center gap-4 md:grid-cols-2 md:gap-6">
                    <Link href={href} tabIndex={-1} aria-hidden="true" className="block min-w-0">
                        <CourseCover url={aula.capaUrl} className="w-full rounded-lg" />
                    </Link>
                    <div className="flex min-w-0 flex-col gap-3">
                        <p id={labelId} className="text-body-small font-semibold uppercase tracking-wide text-brand">
                            {copy.label}
                        </p>
                        <div className="min-w-0 space-y-1">
                            <h2 className="line-clamp-2 text-heading-medium font-semibold text-default">
                                <Link href={href} className="hover:underline focus-visible:outline-2 focus-visible:outline-offset-2">
                                    {aula.titulo}
                                </Link>
                            </h2>
                            <p className="truncate text-body text-subtle">{support}</p>
                        </div>
                        {kind === "continuar" && (
                            <div className="space-y-2">
                                <div className="flex items-center justify-between gap-2 text-body-small text-subtle">
                                    <span>Quanto você já assistiu</span>
                                    <span>{aula.percentAssistido}% assistido</span>
                                </div>
                                <CourseProgressBar percent={aula.percentAssistido} label={`Progresso em ${aula.titulo}`} />
                            </div>
                        )}
                        <div>
                            <Button asChild appearance="primary">
                                <Link href={href}>{copy.cta}</Link>
                            </Button>
                        </div>
                    </div>
                </div>
            </Card>
        </motion.div>
    )
}
