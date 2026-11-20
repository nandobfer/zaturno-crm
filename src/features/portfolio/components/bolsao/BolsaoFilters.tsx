"use client"

import { Building2, MapPin, MessageCircle, Undo2 } from "lucide-react"
import { Switch } from "@/components/ui/switch"
import { CadastroMultiSelect } from "@/features/cadastros/components/CadastroMultiSelect"
import { FilterGroup } from "@/features/cadastros/components/FilterGroup"
import { ListFilters } from "@/features/cadastros/components/ListFilters"
import { CLIENT_BOLSAO_MOTIVOS, clientBolsaoReasonLabel, type ClientBolsaoMotivo } from "@/features/clients/utils/client-bolsao"
import type { BolsaoTabFilters } from "../../hooks/usePortfolioUrlState"

const REASON_OPTIONS = CLIENT_BOLSAO_MOTIVOS.map((value) => ({ value, label: clientBolsaoReasonLabel(value, null) }))

interface BolsaoFiltersProps {
    values: BolsaoTabFilters
    onChange: (values: BolsaoTabFilters) => void
    onClear: () => void
    total: number
    cities: string[]
    /** Filial: só na tela Carteiras (issue #88). */
    branches?: Array<{ id: string; nome: string }>
}

/** Filtros da aba Bolsão (na URL): busca, filial (tela Carteiras), cidade, motivo e "Com conversa esperando". */
export function BolsaoFilters({ values, onChange, onClear, total, cities, branches }: BolsaoFiltersProps) {
    return (
        <ListFilters
            total={total}
            onClear={onClear}
            search={{ value: values.busca_bolsao, onChange: (busca_bolsao) => onChange({ ...values, busca_bolsao }), placeholder: "Nome, CNPJ/CPF, cidade ou celular..." }}
        >
            {branches && branches.length > 0 && (
                <FilterGroup label="Filial" className="min-w-[180px] flex-1">
                    <CadastroMultiSelect
                        options={branches.map((branch) => ({ value: branch.id, label: branch.nome }))}
                        selected={values.filial_bolsao}
                        onSelect={(filial_bolsao) => onChange({ ...values, filial_bolsao })}
                        placeholder="Todas"
                        icon={Building2}
                        searchable
                        searchPlaceholder="Buscar filial..."
                    />
                </FilterGroup>
            )}
            <FilterGroup label="Cidade" className="min-w-[180px] flex-1">
                <CadastroMultiSelect
                    options={cities.map((city) => ({ value: city, label: city }))}
                    selected={values.cidade}
                    onSelect={(cidade) => onChange({ ...values, cidade })}
                    placeholder="Todas"
                    icon={MapPin}
                    searchable
                    searchPlaceholder="Buscar cidade..."
                />
            </FilterGroup>
            <FilterGroup label="Motivo" className="min-w-[200px] flex-1">
                <CadastroMultiSelect
                    options={REASON_OPTIONS}
                    selected={values.motivo}
                    onSelect={(motivo) => onChange({ ...values, motivo: motivo as ClientBolsaoMotivo[] })}
                    placeholder="Todos"
                    icon={Undo2}
                />
            </FilterGroup>
            <FilterGroup label="Conversa" className="min-w-[200px] flex-1">
                <label className="flex h-10 cursor-pointer items-center gap-2 rounded-md border px-3 text-sm">
                    <Switch checked={values.esperando === "1"} onCheckedChange={(checked) => onChange({ ...values, esperando: checked ? "1" : "" })} aria-label="Com conversa esperando" />
                    <MessageCircle className="h-4 w-4 text-muted-foreground" aria-hidden />
                    <span className="truncate">Com conversa esperando</span>
                </label>
            </FilterGroup>
        </ListFilters>
    )
}
