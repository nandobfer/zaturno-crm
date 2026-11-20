"use client"

import { OptionTabs } from "@/components/crm/option-tabs"
import { Select } from "@/components/zaturno/select"
import { Tabs } from "@/components/zaturno/tabs"
import { ACTIVE_ALERT_TYPES, ALERT_TABS, ALERT_TYPE_DEFS, type ActiveAlertType, type AlertTab, type AlertView } from "../constants"

/** O Select do DS não aceita valor vazio: "todos" representa o filtro limpo. */
const ALL = "todos"
const TAB_LABELS: Record<AlertTab, string> = { abertos: "Abertos", resolvidos: "Resolvidos", ignorados: "Ignorados" }
const TYPE_OPTIONS = [{ value: ALL, label: "Todos os tipos" }, ...ACTIVE_ALERT_TYPES.map((tipo) => ({ value: tipo, label: ALERT_TYPE_DEFS[tipo].label }))]
const fromSelect = (value: string) => (value === ALL ? "" : value)

interface AlertsFiltersProps {
    aba: AlertTab
    visao: AlertView
    tipo: ActiveAlertType | ""
    responsavel: string
    canSeeTeam: boolean
    contagem: Record<AlertTab, number> | undefined
    responsaveis: ReadonlyArray<{ id: string; nome: string }>
    onChange: (next: { aba?: AlertTab; visao?: AlertView; tipo?: ActiveAlertType | ""; responsavel?: string }) => void
}

/** Abas Abertos/Resolvidos/Ignorados à esquerda; Meus/Equipe, Tipo e Responsável (só na Equipe) à direita. */
export function AlertsFilters({ aba, visao, tipo, responsavel, canSeeTeam, contagem, responsaveis, onChange }: AlertsFiltersProps) {
    return (
        <div className="flex flex-wrap items-end justify-between gap-200">
            {/* Três abas cabem sempre: sem a rolagem da lista do DS, que mostrava uma barra de 1px. */}
            <Tabs
                className="[&_[role=tablist]]:overflow-visible"
                label="Situação dos alertas"
                value={aba}
                onValueChange={(value) => onChange({ aba: value as AlertTab })}
                items={ALERT_TABS.map((tab) => ({ value: tab, label: TAB_LABELS[tab], count: contagem?.[tab] }))}
            />
            <div className="flex flex-wrap items-end gap-150">
                {canSeeTeam && (
                    <OptionTabs
                        aria-label="Quais alertas"
                        size="md"
                        value={visao}
                        onChange={(value) => onChange({ visao: value })}
                        options={[
                            { value: "meus", label: "Meus" },
                            { value: "equipe", label: "Equipe" },
                        ]}
                    />
                )}
                <Select label="Tipo" options={TYPE_OPTIONS} value={tipo || ALL} onValueChange={(value) => onChange({ tipo: fromSelect(value) as ActiveAlertType | "" })} className="min-w-[13rem]" />
                {canSeeTeam && visao === "equipe" && (
                    <Select
                        label="Responsável"
                        options={[{ value: ALL, label: "Todos" }, { value: "sem", label: "Sem responsável" }, ...responsaveis.map((person) => ({ value: person.id, label: person.nome }))]}
                        value={responsavel || ALL}
                        onValueChange={(value) => onChange({ responsavel: fromSelect(value) })}
                        className="min-w-[13rem]"
                    />
                )}
            </div>
        </div>
    )
}
