"use client"

import { UserMinus } from "lucide-react"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { cn } from "@/lib/utils"
import type { CompanyMemberOption } from "@/features/companies/hooks/useCompanyDirectory"

const NONE = "__sem__"

interface AssigneeSelectProps {
    value: string | null
    valueLabel: string | null
    members: CompanyMemberOption[]
    onChange: (id: string | null, nome: string | null) => void
    disabled?: boolean
    compact?: boolean
}

/** Seletor de responsável no próprio card (troca de dono é rotina do gerente — FR-025). */
export function AssigneeSelect({ value, valueLabel, members, onChange, disabled, compact }: AssigneeSelectProps) {
    if (disabled) {
        return (
            <span className={cn("min-w-0 truncate text-[11px]", value ? "text-foreground" : "font-semibold text-amber-700 dark:text-amber-400")}>
                {valueLabel ?? "Sem responsável"}
            </span>
        )
    }
    return (
        <div onClick={(event) => event.stopPropagation()} onPointerDown={(event) => event.stopPropagation()} className="min-w-0 flex-1">
            <Select
                value={value ?? NONE}
                onValueChange={(next) => {
                    const id = next === NONE ? null : next
                    onChange(id, id ? (members.find((member) => member.id === id)?.nome ?? null) : null)
                }}
            >
                <SelectTrigger
                    aria-label="Responsável"
                    className={cn("h-7 min-w-0 gap-1 px-2 text-[11px]", compact && "border-transparent bg-transparent shadow-none", !value && "border-amber-300 bg-amber-50 font-semibold text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300")}
                >
                    <SelectValue placeholder="Sem responsável">{valueLabel ?? (value ? "Responsável" : "Sem responsável")}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                    <SelectItem value={NONE}>
                        <span className="flex items-center gap-1.5">
                            <UserMinus className="h-3.5 w-3.5" aria-hidden /> Sem responsável
                        </span>
                    </SelectItem>
                    {members.map((member) => (
                        <SelectItem key={member.id} value={member.id}>
                            {member.nome}
                        </SelectItem>
                    ))}
                </SelectContent>
            </Select>
        </div>
    )
}
