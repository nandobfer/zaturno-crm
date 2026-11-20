"use client"

import { PackageCheck } from "lucide-react"
import { CadastroMultiSelect } from "@/features/cadastros/components/CadastroMultiSelect"
import { StatusPill } from "@/features/cadastros/components/StatusPill"

interface StatusFilterMultiSelectProps {
  selected: string[]
  onSelect: (values: string[]) => void
  placeholder?: string
}

export function StatusFilterMultiSelect({
  selected,
  onSelect,
  placeholder = "Todos",
}: StatusFilterMultiSelectProps) {
  return (
    <CadastroMultiSelect
      selected={selected}
      onSelect={onSelect}
      options={[
        { value: "ativo", label: "Ativos" },
        { value: "inativo", label: "Inativos" },
      ]}
      placeholder={placeholder}
      icon={PackageCheck}
      renderLabel={(option) => (
        <StatusPill
          active={option.value === "ativo"}
          activeLabel="Ativo"
          inactiveLabel="Inativo"
        />
      )}
    />
  )
}
