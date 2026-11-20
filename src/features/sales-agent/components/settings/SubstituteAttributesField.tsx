"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Check } from "lucide-react"
import { Label } from "@/components/ui/label"
import { cn } from "@/lib/utils"
import type { AgentAttributeDto } from "../../types"

export const SUBSTITUTE_HELP = "O agente só oferece um substituto com os mesmos valores nestes atributos. Sem nenhum, ele não oferece substituto."

/**
 * "Atributos que o substituto mantém" (aba Conhecimento, issue #285): quando o produto pedido está
 * sem estoque, o agente só oferece outro com os MESMOS valores nestes atributos (ex.: Medida e
 * Aplicação). Cada empresa escolhe os seus; atributo interno não aparece.
 */
export function SubstituteAttributesField({ attributes, value, onChange }: { attributes: AgentAttributeDto[]; value: string[]; onChange: (next: string[]) => void }) {
    const selected = new Set(value)
    const toggle = (chave: string) => onChange(selected.has(chave) ? value.filter((key) => key !== chave) : [...value, chave])
    return (
        <div className="space-y-1.5" role="group" aria-labelledby="substitute-attributes-label">
            <Label id="substitute-attributes-label">Atributos que o substituto mantém</Label>
            <p className="text-xs text-muted-foreground">{SUBSTITUTE_HELP}</p>
            {attributes.length === 0 ? (
                <p className="text-xs text-muted-foreground">Nenhum atributo do produto disponível.</p>
            ) : (
                <div className="flex flex-wrap gap-1.5">
                    {attributes.map((attr) => {
                        const on = selected.has(attr.chave)
                        return (
                            <button
                                key={attr.chave}
                                type="button"
                                aria-pressed={on}
                                onClick={() => toggle(attr.chave)}
                                className={cn("inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs transition-colors", on ? "border-primary bg-primary/10 font-medium text-primary" : "text-muted-foreground hover:bg-muted/60")}
                            >
                                <AnimatePresence initial={false}>
                                    {on && (
                                        <motion.span key="on" initial={{ width: 0, opacity: 0 }} animate={{ width: "auto", opacity: 1 }} exit={{ width: 0, opacity: 0 }} transition={{ duration: 0.15 }} className="inline-flex">
                                            <Check className="h-3 w-3" aria-hidden />
                                        </motion.span>
                                    )}
                                </AnimatePresence>
                                {attr.rotulo}
                            </button>
                        )
                    })}
                </div>
            )}
        </div>
    )
}
