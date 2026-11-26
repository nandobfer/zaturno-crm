"use client"

import { AnimatePresence, motion } from "framer-motion"
import { CircleCheck, LoaderCircle } from "lucide-react"
import { AssistantMark } from "@/features/assistant/components/AssistantMark"
import type { AssistantPage } from "../../../agent-schemas"
import { DemoFrame, demoTransition, shown } from "./DemoFrame"
import { useDemoLoop } from "./useDemoLoop"

type Script = AssistantPage["demonstracao"]["roteiro"]
type Scene = Script["cenas"][number]

/** Passos de uma cena: o pedido, cada ação e a resposta. */
export const sceneSteps = (scene: Scene) => scene.acoes.length + 2

/** Cena e passo local a partir do passo global da demo (as cenas em sequência). */
export function assistantPosition(cenas: Scene[], step: number): { scene: number; local: number } {
    let rest = step
    for (let index = 0; index < cenas.length; index += 1) {
        const size = sceneSteps(cenas[index]!)
        if (rest <= size || index === cenas.length - 1) return { scene: index, local: Math.min(rest, size) }
        rest -= size
    }
    return { scene: 0, local: 0 }
}

function SceneView({ scene, local, animated }: { scene: Scene; local: number; animated: boolean }) {
    const doneActions = Math.max(0, local - 1)
    return (
        <div className="flex flex-col gap-200">
            <motion.p initial={false} animate={shown(local >= 1)} transition={demoTransition} className="max-w-sm self-end rounded-300 rounded-br-100 bg-neutral px-200 py-100 text-body text-pretty text-default">
                {scene.pedido}
            </motion.p>
            <div className="flex items-start gap-150">
                <span aria-hidden className="inline-flex size-500 shrink-0 items-center justify-center rounded-circle bg-brand-subtlest">
                    <AssistantMark height={24} minHeight={0} />
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-150">
                    <ul className="flex flex-col gap-075">
                        {scene.acoes.map((action, index) => {
                            const done = index < doneActions
                            const running = animated && index === doneActions && local >= 1 && local <= scene.acoes.length
                            return (
                                <motion.li key={action.id} initial={false} animate={shown(done || running)} transition={demoTransition} className="flex items-center gap-100 text-body-small text-subtle">
                                    {done ? (
                                        <CircleCheck aria-hidden className="size-icon-sm shrink-0 text-icon-success" />
                                    ) : (
                                        <motion.span aria-hidden className="inline-flex" animate={running ? { rotate: 360 } : undefined} transition={{ duration: 1, repeat: Infinity, ease: "linear" }}>
                                            <LoaderCircle className="size-icon-sm text-icon-brand" />
                                        </motion.span>
                                    )}
                                    {action.texto}
                                </motion.li>
                            )
                        })}
                    </ul>
                    <motion.p initial={false} animate={shown(local >= sceneSteps(scene))} transition={demoTransition} className="rounded-300 rounded-tl-100 bg-surface px-200 py-100 text-body text-pretty text-default">
                        {scene.resposta}
                    </motion.p>
                </div>
            </div>
        </div>
    )
}

/**
 * Demonstração do Agente Assistente (ZC-58): cada pedido publicado vira ações marcadas uma a uma e a resposta; as cenas
 * se alternam. Com movimento reduzido, todas as cenas aparecem completas, uma abaixo da outra.
 */
export function AssistantDemo({ caption, script }: { caption: string; script: Script }) {
    const total = script.cenas.reduce((sum, scene) => sum + sceneSteps(scene), 0)
    const { ref, step, reduced } = useDemoLoop<HTMLElement>(total)
    const position = assistantPosition(script.cenas, step)
    return (
        <DemoFrame ref={ref} caption={caption} testId="assistant-demo">
            {reduced ? (
                <div className="flex flex-col gap-400">
                    {script.cenas.map((scene) => (
                        <SceneView key={scene.id} scene={scene} local={sceneSteps(scene)} animated={false} />
                    ))}
                </div>
            ) : (
                <AnimatePresence mode="wait" initial={false}>
                    <motion.div key={script.cenas[position.scene]!.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}>
                        <SceneView scene={script.cenas[position.scene]!} local={position.local} animated />
                    </motion.div>
                </AnimatePresence>
            )}
        </DemoFrame>
    )
}
