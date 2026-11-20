"use client"

import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { Check, Sparkles } from "lucide-react"
import { Skeleton } from "@/components/zaturno/skeleton"
import { cn } from "@/lib/utils"
import { AUDIENCE_PRESET_ICON } from "@/features/audience-presets/components/preset-icons"
import type { ReadyAudienceDto } from "@/features/audience-presets/types"
import { StepSection } from "../StepSection"

interface ReadyAudiencesProps {
    items: ReadyAudienceDto[] | undefined
    loading: boolean
    /** Público pronto aplicado (só o rótulo gravado na campanha). */
    selectedId: string | null
    onApply: (item: ReadyAudienceDto) => void
    /** Desfaz o público pronto e limpa os filtros ("Começar do zero" e clicar de novo no cartão). */
    onClear: () => void
    selectedName?: string | null
}

/**
 * "Comece por um público pronto" (#197): um clique preenche os filtros (que continuam editáveis). Sem
 * nenhum público ativo e disponível, a seção não aparece.
 */
export function ReadyAudiences({ items, loading, selectedId, selectedName, onApply, onClear }: ReadyAudiencesProps) {
    const reduce = useReducedMotion()
    if (!loading && !items?.length) return null
    return (
        <StepSection icon={Sparkles} title="Comece por um público pronto" description="Um clique aplica os filtros. Você pode ajustar depois.">
            {loading && !items ? (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3" aria-busy="true">
                    <Skeleton shape="rect" className="h-36" />
                    <Skeleton shape="rect" className="h-36" />
                    <Skeleton shape="rect" className="h-36" />
                </div>
            ) : (
                // Três por linha; a última linha ocupa a largura toda (como no protótipo).
                <ul className="flex flex-wrap gap-3" aria-label="Públicos prontos">
                    <AnimatePresence initial={false}>
                        {(items ?? []).map((item) => {
                            const Icon = AUDIENCE_PRESET_ICON[item.icone]
                            const selected = item.id === selectedId
                            return (
                                <motion.li key={item.id} className="min-w-[180px] flex-1 basis-[30%]" initial={reduce ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={reduce ? undefined : { opacity: 0 }} transition={{ duration: 0.2 }}>
                                    <button
                                        type="button"
                                        aria-pressed={selected}
                                        onClick={() => (selected ? onClear() : onApply(item))}
                                        className={cn(
                                            // A borda tem sempre 1px e a seleção é um contorno por dentro (sombra, sem ocupar espaço):
                                            // trocar a espessura da borda empurrava o conteúdo ao clicar.
                                            "flex h-full w-full flex-col gap-2 rounded-md border p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focused",
                                            selected ? "border-brand bg-brand-subtlest shadow-[inset_0_0_0_1px_var(--sp-border-brand)]" : "hover:border-brand hover:bg-neutral-subtle-hovered",
                                        )}
                                    >
                                        {/* Altura do ✓ reservada: ele aparece sem empurrar o nome para baixo. */}
                                        <span className="flex h-6 items-center justify-between gap-2">
                                            <Icon className="h-5 w-5 text-primary" aria-hidden />
                                            <AnimatePresence initial={false}>
                                                {selected && (
                                                    <motion.span key="check" initial={reduce ? false : { scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={reduce ? undefined : { scale: 0.5, opacity: 0 }} transition={{ duration: 0.15 }} className="flex h-6 w-6 items-center justify-center rounded-full bg-primary text-primary-foreground" aria-hidden>
                                                        <Check className="h-3.5 w-3.5" />
                                                    </motion.span>
                                                )}
                                            </AnimatePresence>
                                        </span>
                                        <span className="block text-sm font-semibold leading-tight">{item.nome}</span>
                                        {item.descricao && <span className="block text-xs text-muted-foreground">{item.descricao}</span>}
                                        <span className="mt-auto block pt-1 font-mono text-xs tabular-nums">
                                            {item.clientes.toLocaleString("pt-BR")} cliente{item.clientes === 1 ? "" : "s"}
                                        </span>
                                    </button>
                                </motion.li>
                            )
                        })}
                    </AnimatePresence>
                </ul>
            )}
            <AnimatePresence initial={false}>
                {selectedId && selectedName && (
                    <motion.div
                        key="aplicado"
                        role="status"
                        initial={reduce ? false : { opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        exit={reduce ? undefined : { opacity: 0, height: 0 }}
                        transition={{ duration: 0.2 }}
                        className="overflow-hidden"
                    >
                        <p className="flex items-start gap-3 rounded-md bg-information p-4 text-sm">
                            <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-information" aria-hidden />
                            <span>
                                Público pronto <strong className="font-semibold">{selectedName}</strong> aplicado. Ajuste os filtros abaixo se precisar.{" "}
                                <button type="button" onClick={onClear} className="font-medium text-primary underline underline-offset-2">
                                    Começar do zero
                                </button>
                            </span>
                        </p>
                    </motion.div>
                )}
            </AnimatePresence>
        </StepSection>
    )
}
