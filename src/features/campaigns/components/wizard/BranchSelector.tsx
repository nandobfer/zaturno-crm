"use client"

import { useMemo } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { AlertTriangle } from "lucide-react"
import { MultiAutocomplete, type AutocompleteOption } from "@/components/crm/multi-autocomplete"
import { OptionTabs } from "@/components/crm/option-tabs"
import { Skeleton } from "@/components/zaturno/skeleton"
import type { CompanyBranchOption } from "@/features/companies/hooks/useCompanyDirectory"

interface BranchSelectorProps {
    value: "todas" | string[]
    onChange: (value: "todas" | string[]) => void
    branches: CompanyBranchOption[] | undefined
    loading?: boolean
    disabled?: boolean
    /** Rótulo acessível do seletor (padrão: filiais do segmento). */
    label?: string
    /** Aviso quando "Escolher filiais" está sem nenhuma (padrão: público vazio). */
    emptyWarning?: string
}

type Mode = "todas" | "escolher"
const MODES = [
    { value: "todas", label: "Todas as filiais" },
    { value: "escolher", label: "Escolher filiais" },
] as const

/** Opções do autocomplete: filiais agrupadas por UF ("Filial" · cidade). */
export function branchOptions(branches: readonly CompanyBranchOption[]): AutocompleteOption[] {
    return [...branches]
        .sort((a, b) => a.uf.localeCompare(b.uf) || a.nome.localeCompare(b.nome, "pt-BR"))
        .map((branch) => ({ value: branch.id, label: branch.nome, description: branch.cidade, group: branch.uf || "Sem UF" }))
}

/** Filiais do segmento: "Todas" (inclui as criadas depois) ou escolha por autocomplete agrupado por UF. */
export function BranchSelector({ value, onChange, branches, loading, disabled, label = "Filiais do segmento", emptyWarning = "Nenhuma filial escolhida: o público fica vazio." }: BranchSelectorProps) {
    const options = useMemo(() => branchOptions(branches ?? []), [branches])
    const mode: Mode = value === "todas" ? "todas" : "escolher"

    return (
        <div className="space-y-3">
            <div className="space-y-1.5">
                <OptionTabs
                    options={MODES}
                    value={mode}
                    size="md"
                    aria-label={label}
                    disabled={disabled}
                    onChange={(next) => onChange(next === "todas" ? "todas" : [])}
                />
                <p className="text-xs text-muted-foreground">
                    {mode === "todas" ? "Inclui as filiais que forem criadas depois." : "Busque pelo nome, cidade ou UF. Use \u201cSelecionar todas\u201d para incluir uma UF inteira."}
                </p>
            </div>
            <AnimatePresence initial={false}>
                {mode === "escolher" && (
                    <motion.div key="escolher" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.2 }} className="space-y-2">
                        {loading ? (
                            <Skeleton shape="rect" className="h-9" />
                        ) : options.length === 0 ? (
                            <p className="text-sm text-muted-foreground">Nenhuma filial disponível no seu escopo.</p>
                        ) : (
                            <MultiAutocomplete
                                aria-label="Filiais escolhidas"
                                options={options}
                                value={value === "todas" ? [] : value}
                                onChange={onChange}
                                placeholder="Buscar filial…"
                                emptyText="Nenhuma filial encontrada"
                                chipLabel={(option) => `${option.label} · ${option.group}`}
                                selectableGroups
                                disabled={disabled}
                            />
                        )}
                        {value !== "todas" && value.length === 0 && options.length > 0 && (
                            <p className="flex items-center gap-1.5 text-xs text-warning">
                                <AlertTriangle className="h-3.5 w-3.5" aria-hidden /> {emptyWarning}
                            </p>
                        )}
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    )
}
