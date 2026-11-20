"use client"

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useCompanyMembers } from "@/features/companies/hooks/useCompanyDirectory"
import { useCurrentUser } from "@/features/users/hooks/useCurrentUser"

const SELF = "__eu__"

interface ResponsibleFieldProps {
    id: string
    /** `null` = a própria pessoa. */
    value: string | null
    onChange: (id: string | null) => void
    invalid?: boolean
}

/** Responsável (só para quem vê a equipe): "Eu" ou um membro da empresa; o servidor confere a filial. */
export function ResponsibleField({ id, value, onChange, invalid }: ResponsibleFieldProps) {
    const members = useCompanyMembers()
    const { data: me } = useCurrentUser()
    const options = (members.data ?? []).filter((member) => member.id !== me?._id)
    return (
        <Select value={value ?? SELF} onValueChange={(next) => onChange(next === SELF ? null : next)}>
            <SelectTrigger id={id} aria-label="Responsável" aria-invalid={invalid || undefined} className="h-10 w-full">
                <SelectValue />
            </SelectTrigger>
            <SelectContent>
                <SelectItem value={SELF}>Eu</SelectItem>
                {options.map((member) => (
                    <SelectItem key={member.id} value={member.id}>
                        {member.nome}
                    </SelectItem>
                ))}
            </SelectContent>
        </Select>
    )
}
