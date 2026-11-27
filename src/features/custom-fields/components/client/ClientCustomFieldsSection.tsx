"use client"

import { motion } from "framer-motion"
import { Lock } from "lucide-react"
import { listContainer, listItem } from "@/components/motion/presets"
import type { CustomFieldDto, CustomFieldValues } from "../../types"
import { useActiveCustomFields } from "../../hooks/useCustomFields"
import { formatCustomFieldValue } from "../../utils/format"
import { CustomFieldText } from "../CustomFieldValueLink"

interface ClientCustomFieldsSectionProps {
    campos: CustomFieldValues
    /** Fonte dona quando o cliente veio dela: os campos "da fonte" aparecem com cadeado. */
    lockedSource: string | null
    /** Texto do campo sem valor (a página do cliente usa "Não informado"). */
    emptyLabel?: string
}

/** "Informações adicionais" na ficha: os campos personalizados NÃO destacados, por grupo. Sem campos, nada. */
export function ClientCustomFieldsSection({ campos, lockedSource, emptyLabel = "—" }: ClientCustomFieldsSectionProps) {
    const { data: all = [] } = useActiveCustomFields("clientes")
    // Os destacados já aparecem na faixa abaixo do nome: aqui ficam os demais.
    const defs = all.filter((def) => !def.apresentacao.destaque)
    if (defs.length === 0) return null
    const groups = new Map<string, CustomFieldDto[]>()
    for (const def of defs) groups.set(def.grupo, [...(groups.get(def.grupo) ?? []), def])

    return (
        <section className="rounded-xl border p-4" aria-labelledby="client-custom-fields-title">
            <h2 id="client-custom-fields-title" className="mb-3 text-sm font-semibold">
                Informações adicionais
            </h2>
            <div className="space-y-3">
                {[...groups].map(([grupo, fields]) => (
                    <div key={grupo || "_"}>
                        {grupo && <h3 className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{grupo}</h3>}
                        <motion.dl variants={listContainer} initial="hidden" animate="visible" className="grid gap-2 sm:grid-cols-2">
                            {fields.map((def) => {
                                const locked = Boolean(lockedSource) && def.preenchidoPor === "fonte"
                                const text = formatCustomFieldValue(def, campos[def.chave])
                                return (
                                    <motion.div key={def.chave} variants={listItem} className="rounded-lg bg-muted/50 px-2.5 py-2">
                                        <dt className="flex items-center gap-1 text-[10px] uppercase tracking-wide text-muted-foreground">
                                            {def.rotulo}
                                            {locked && <Lock className="h-3 w-3" aria-label={`Vem do ${lockedSource}`} />}
                                        </dt>
                                        <dd className={text ? "text-sm font-medium" : "text-sm text-muted-foreground"}>{text ? <CustomFieldText def={def} value={campos[def.chave]} text={text} className="break-all" /> : emptyLabel}</dd>
                                    </motion.div>
                                )
                            })}
                        </motion.dl>
                    </div>
                ))}
            </div>
        </section>
    )
}
