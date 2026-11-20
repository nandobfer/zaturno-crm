"use client"

import Link from "next/link"
import { motion } from "framer-motion"
import { Button } from "@/components/zaturno/button"
import { Card } from "@/components/zaturno/card"
import { fadeUp } from "@/components/motion/presets"
import type { ScreenHelpDto } from "../../student-types"
import { formatTotalDuration } from "../../utils/lessons-count-label"
import { LessonRowLink } from "./LessonRowLink"
import { lessonHref } from "./student-paths"

interface ScreenHelpBlockProps {
    ajuda: ScreenHelpDto
    /** Caminho de origem (já validado) ou a home da empresa. */
    returnHref: string
}

/**
 * "Ajuda para a tela X": aparece só quando a pessoa chegou pelo botão de ajuda de dentro de um CRM a que tem acesso.
 * Lista as aulas dos cursos liberados que ensinam a tela e volta exatamente para ela.
 */
export function ScreenHelpBlock({ ajuda, returnHref }: ScreenHelpBlockProps) {
    const title = ajuda.telaLabel ? `Ajuda para a tela ${ajuda.telaLabel}` : "Ajuda para a tela em que você estava"
    return (
        <motion.div variants={fadeUp} initial="hidden" animate="visible">
            <Card
                title={title}
                description={ajuda.aulas.length > 0 ? "Aulas que ensinam esta tela." : "Ainda não há aula para esta tela. Veja os cursos abaixo."}
                actions={
                    <Button asChild appearance="default" iconBefore="arrow-left">
                        <Link href={returnHref}>{`Voltar para o ${ajuda.empresa.nome}`}</Link>
                    </Button>
                }
            >
                {ajuda.aulas.length > 0 && (
                    <ul className="space-y-2">
                        {ajuda.aulas.map((aula) => (
                            <li key={aula.aulaId}>
                                <LessonRowLink
                                    href={lessonHref(aula.cursoSlug, aula.aulaId)}
                                    titulo={aula.titulo}
                                    capaUrl={aula.capaUrl}
                                    duracaoSegundos={aula.duracaoSegundos}
                                    subtitle={aula.duracaoSegundos > 0 ? `${aula.cursoTitulo} · ${formatTotalDuration(aula.duracaoSegundos)}` : aula.cursoTitulo}
                                />
                            </li>
                        ))}
                    </ul>
                )}
            </Card>
        </motion.div>
    )
}
