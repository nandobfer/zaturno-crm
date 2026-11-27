"use client"

import { motion } from "framer-motion"
import { AlertTriangle, CheckCircle2 } from "lucide-react"
import { listContainer, listItem } from "@/components/motion/presets"
import { cn } from "@/lib/zaturno/utils"
import type { CustomFieldValues } from "../../types"
import { useActiveCustomFields } from "../../hooks/useCustomFields"
import { customFieldHighlight, type CustomFieldHighlight } from "../../utils/format"
import { CustomFieldValueLink } from "../CustomFieldValueLink"

const STYLE: Record<CustomFieldHighlight["estilo"], string> = {
    selo: "border-primary/20 bg-primary/10 font-medium text-primary",
    alerta: "border-transparent bg-danger font-medium text-danger",
    positivo: "border-transparent bg-success font-medium text-success",
    neutro: "border-border bg-muted/60 text-foreground",
    apagado: "border-transparent bg-muted/40 text-muted-foreground",
}

/**
 * Faixa de destaques abaixo do nome do cliente: os campos personalizados marcados "Destacar no topo
 * da ficha", formatados pelo tipo. Vazio some; sem destaque, nada.
 */
export function ClientHighlights({ campos }: { campos: CustomFieldValues }) {
    const { data: defs = [] } = useActiveCustomFields("clientes")
    const items = defs.filter((def) => def.apresentacao.destaque).map((def) => ({ chave: def.chave, item: customFieldHighlight(def, campos[def.chave]) })).filter((entry) => entry.item !== null)
    if (items.length === 0) return null

    return (
        <motion.ul variants={listContainer} initial="hidden" animate="visible" className="flex flex-wrap gap-1.5" aria-label="Destaques do cliente">
            {items.map(({ chave, item }) => {
                const Icon = item!.estilo === "alerta" ? AlertTriangle : item!.estilo === "positivo" ? CheckCircle2 : null
                return (
                    <motion.li key={chave} variants={listItem} title={item!.rotulo} className={cn("inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs", STYLE[item!.estilo])}>
                        {Icon && <Icon className="h-3 w-3" aria-hidden />}
                        {item!.estilo === "selo" && <span className="sr-only">{item!.rotulo}: </span>}
                        {item!.link ? (
                            <>
                                {item!.rotulo}: <CustomFieldValueLink link={item!.link} className="break-all" />
                            </>
                        ) : (
                            item!.texto
                        )}
                    </motion.li>
                )
            })}
        </motion.ul>
    )
}
