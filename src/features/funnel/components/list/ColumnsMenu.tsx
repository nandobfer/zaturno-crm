"use client"

import { motion } from "framer-motion"
import { Columns3, Lock, RotateCcw } from "lucide-react"
import { listContainer, listItem } from "@/components/motion/presets"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import type { CustomFieldDto } from "@/features/custom-fields/types"
import { TABLE_COLUMN_LABEL } from "../../utils/lead-table-columns"
import { customColumnKey, DEFAULT_VISIBLE_COLUMNS, IN_DEVELOPMENT_COLUMNS, REQUIRED_COLUMNS, TABLE_COLUMN_KEYS, type TableColumnKey } from "../../utils/lead-table"

interface ColumnsMenuProps {
    visible: readonly TableColumnKey[]
    fields: readonly CustomFieldDto[]
    onChange: (columns: TableColumnKey[]) => void
}

function Option({ id, label, checked, locked, inDevelopment, onToggle }: { id: string; label: string; checked: boolean; locked?: boolean; inDevelopment?: boolean; onToggle: () => void }) {
    const disabled = locked || inDevelopment
    return (
        <motion.label variants={listItem} htmlFor={id} className={`flex items-center gap-2 rounded px-2 py-1.5 text-sm ${disabled ? "cursor-not-allowed text-muted-foreground" : "cursor-pointer hover:bg-muted"}`}>
            <Checkbox id={id} checked={checked} disabled={disabled} onCheckedChange={onToggle} />
            <span className="min-w-0 flex-1 truncate">{label}</span>
            {locked && <Lock className="h-3 w-3 shrink-0" aria-label="Sempre visível" />}
            {inDevelopment && <span className="shrink-0 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">Em desenvolvimento</span>}
        </motion.label>
    )
}

/**
 * Botão "Colunas" da visão Lista: mostra ou oculta colunas, inclusive os campos personalizados do
 * cliente. Cliente e Etapa sempre aparecem; as do Bolsão ficam "Em desenvolvimento" (#50).
 */
export function ColumnsMenu({ visible, fields, onChange }: ColumnsMenuProps) {
    const toggle = (key: TableColumnKey) => onChange(visible.includes(key) ? visible.filter((item) => item !== key) : [...visible, key])
    return (
        <Popover>
            <PopoverTrigger asChild>
                <Button variant="outline" className="h-9 px-4">
                    <Columns3 aria-hidden /> Colunas
                </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-72 p-2">
                <motion.div variants={listContainer} initial="hidden" animate="visible" className="max-h-[60vh] overflow-y-auto" role="group" aria-label="Colunas visíveis">
                    {TABLE_COLUMN_KEYS.map((key) => (
                        <Option
                            key={key}
                            id={`coluna-${key}`}
                            label={TABLE_COLUMN_LABEL[key]}
                            checked={REQUIRED_COLUMNS.includes(key) || visible.includes(key)}
                            locked={REQUIRED_COLUMNS.includes(key)}
                            inDevelopment={IN_DEVELOPMENT_COLUMNS.includes(key)}
                            onToggle={() => toggle(key)}
                        />
                    ))}
                    {fields.length > 0 && (
                        <>
                            <p className="mt-2 border-t px-2 pb-1 pt-2 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Campos do cliente</p>
                            {fields.map((def) => {
                                const key = customColumnKey(def.chave)
                                return <Option key={key} id={`coluna-${key}`} label={def.rotulo} checked={visible.includes(key)} onToggle={() => toggle(key)} />
                            })}
                        </>
                    )}
                </motion.div>
                <Button variant="ghost" size="sm" className="mt-1 w-full justify-start text-xs" onClick={() => onChange([...DEFAULT_VISIBLE_COLUMNS])}>
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden /> Restaurar padrão
                </Button>
            </PopoverContent>
        </Popover>
    )
}
