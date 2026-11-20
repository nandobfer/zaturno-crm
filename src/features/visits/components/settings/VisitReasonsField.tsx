"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Plus, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Field } from "@/components/crm/field"
import { Input } from "@/components/ui/input"
import { OTHER_REASON_ID, type VisitReasonDef } from "../../constants"
import { newFieldId } from "../../utils/visit-form"

interface VisitReasonsFieldProps {
    value: VisitReasonDef[]
    onChange: (value: VisitReasonDef[]) => void
    canEdit: boolean
    error?: string
}

/** Motivos de "Sem venda" (issue #51): a empresa acrescenta e tira; "Outro" (com texto) fica sempre no fim. */
export function VisitReasonsField({ value, onChange, canEdit, error }: VisitReasonsFieldProps) {
    const [text, setText] = useState("")
    const other = value.find((item) => item.id === OTHER_REASON_ID)
    const list = value.filter((item) => item.id !== OTHER_REASON_ID)
    const add = () => {
        const nome = text.trim()
        if (nome.length < 2 || value.some((item) => item.nome.toLowerCase() === nome.toLowerCase())) return
        onChange([...list, { id: newFieldId(), nome }, ...(other ? [other] : [])])
        setText("")
    }

    return (
        <Field labelClassName="text-xs font-semibold" id="visita-motivos" label='Motivos de "Sem venda"' error={error} hint='"Outro" sempre aparece e pede o motivo por escrito.'>
            <ul className="flex flex-wrap gap-1.5" aria-label='Motivos de "Sem venda"'>
                <AnimatePresence initial={false}>
                    {[...list, ...(other ? [other] : [])].map((item) => (
                        <motion.li key={item.id} layout="position" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }} transition={{ duration: 0.15 }} className="flex items-center gap-1 rounded-full border bg-muted px-2.5 py-0.5 text-xs">
                            {item.nome}
                            {canEdit && item.id !== OTHER_REASON_ID && list.length > 1 && (
                                <button type="button" onClick={() => onChange(value.filter((reason) => reason.id !== item.id))} aria-label={`Remover ${item.nome}`} className="rounded-full p-0.5 hover:bg-background">
                                    <X className="h-3 w-3" aria-hidden />
                                </button>
                            )}
                        </motion.li>
                    ))}
                </AnimatePresence>
            </ul>
            {canEdit && (
                <div className="mt-2 flex gap-2">
                    <Input
                        id="visita-motivos"
                        value={text}
                        maxLength={60}
                        placeholder="Novo motivo"
                        onChange={(event) => setText(event.target.value)}
                        onKeyDown={(event) => {
                            if (event.key === "Enter") {
                                event.preventDefault()
                                add()
                            }
                        }}
                    />
                    <Button type="button" variant="outline" onClick={add} disabled={text.trim().length < 2}>
                        <Plus className="mr-1 h-4 w-4" aria-hidden /> Adicionar
                    </Button>
                </div>
            )}
        </Field>
    )
}
