"use client"

import { AnimatePresence, motion } from "framer-motion"
import { BellRing, UserCheck } from "lucide-react"
import { OptionTabs } from "@/components/crm/option-tabs"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { CadastroMultiSelect } from "@/features/cadastros/components/CadastroMultiSelect"
import { FilterGroup } from "@/features/cadastros/components/FilterGroup"
import { ListFilters } from "@/features/cadastros/components/ListFilters"
import type { CompanyMemberOption } from "@/features/companies/hooks/useCompanyDirectory"
import { PurchaseStatusFilter } from "@/features/clients/components/PurchaseStatusFilter"
import { PORTFOLIO_ALERT_LABELS, PORTFOLIO_ALERTS, PORTFOLIO_ORDER_LABELS, PORTFOLIO_ORDERS, PORTFOLIO_VIEW_LABELS, PORTFOLIO_VIEWS, type PortfolioOrder, type PortfolioView } from "../constants"
import type { PortfolioFilters as PortfolioFiltersValues } from "../hooks/usePortfolio"
import { ClassificadorListFilters } from "@/features/classificador/components/ClassificadorListFilters"
import { ImportanceFilter } from "@/features/client-importance/components/ImportanceFilter"
import type { ClassificadorClassDto } from "@/features/classificador/types"

interface PortfolioFiltersProps {
    values: PortfolioFiltersValues
    onChange: (values: PortfolioFiltersValues) => void
    onClear: () => void
    total: number
    /** Quem não tem a carteira restrita escolhe "Minha" ou "Da equipe". */
    canSeeTeam: boolean
    members: CompanyMemberOption[]
    riskBand: boolean
    /** Classes do Agente Classificador quando ligado (filtros Classe e Recompra). */
    classificadorClasses?: ClassificadorClassDto[] | null
    /** Opção "Com tarefa atrasada": só com "Tarefas e Agenda". */
    showAlerts: boolean
    /** Opção "Perto de voltar ao Bolsão": só com a Devolução ao Bolsão ligada (issue #88). */
    showReturnAlert?: boolean
    /** Opção "Visita vencida": só com Visitas ligado (issue #51). */
    showVisitAlert?: boolean
}
const VIEW_OPTIONS = PORTFOLIO_VIEWS.map((value) => ({ value, label: PORTFOLIO_VIEW_LABELS[value] }))

/** Painel FILTROS da Minha carteira (na URL): busca, carteira, vendedor (só na equipe), situação de compra, importância, alerta e ordem. */
export function PortfolioFilters({ values, onChange, onClear, total, canSeeTeam, members, riskBand, classificadorClasses = null, showAlerts, showReturnAlert = false, showVisitAlert = false }: PortfolioFiltersProps) {
    const team = values.visao === "equipe"
    const alertOptions = PORTFOLIO_ALERTS.filter((value) => (value === "tarefa_atrasada" ? showAlerts : value === "visita_vencida" ? showVisitAlert : showReturnAlert)).map((value) => ({ value, label: PORTFOLIO_ALERT_LABELS[value] }))
    return (
        <ListFilters
            total={total}
            onClear={onClear}
            search={{ value: values.busca, onChange: (busca) => onChange({ ...values, busca }), placeholder: "Nome, CNPJ/CPF, cidade ou celular..." }}
        >
            {canSeeTeam && (
                <FilterGroup label="Carteira" className="min-w-[180px] flex-1">
                    <OptionTabs<PortfolioView>
                        aria-label="Carteira"
                        options={VIEW_OPTIONS}
                        value={values.visao}
                        // Voltar para "Minha" limpa o vendedor (só vale na equipe).
                        onChange={(visao) => onChange({ ...values, visao, vendedor: visao === "equipe" ? values.vendedor : [] })}
                        className="h-10 items-center"
                    />
                </FilterGroup>
            )}
            <AnimatePresence initial={false}>
                {team && (
                    <motion.div
                        key="vendedor"
                        initial={{ opacity: 0, width: 0 }}
                        animate={{ opacity: 1, width: "auto" }}
                        exit={{ opacity: 0, width: 0 }}
                        transition={{ duration: 0.2 }}
                        className="min-w-0 flex-1 overflow-hidden"
                    >
                        <FilterGroup label="Vendedor" className="min-w-[180px]">
                            <CadastroMultiSelect
                                options={members.map((member) => ({ value: member.id, label: member.nome }))}
                                selected={values.vendedor}
                                onSelect={(vendedor) => onChange({ ...values, vendedor })}
                                placeholder="Todos"
                                icon={UserCheck}
                                searchable
                                searchPlaceholder="Buscar vendedor..."
                            />
                        </FilterGroup>
                    </motion.div>
                )}
            </AnimatePresence>
            <PurchaseStatusFilter selected={values.compras} onSelect={(compras) => onChange({ ...values, compras })} riskBand={riskBand} />
            <ImportanceFilter selected={values.importancia} onSelect={(importancia) => onChange({ ...values, importancia })} />
            {classificadorClasses && <ClassificadorListFilters classes={classificadorClasses} classe={values.classe} recompra={values.recompra} onChange={(patch) => onChange({ ...values, ...patch })} />}
            {alertOptions.length > 0 && (
                <FilterGroup label="Alerta" className="min-w-[200px] flex-1">
                    <CadastroMultiSelect options={alertOptions} selected={values.alerta} onSelect={(alerta) => onChange({ ...values, alerta })} placeholder="Todos" icon={BellRing} />
                </FilterGroup>
            )}
            <FilterGroup label="Ordenar por" className="min-w-[200px] flex-1">
                <Select value={values.ordem} onValueChange={(ordem) => onChange({ ...values, ordem: ordem as PortfolioOrder })}>
                    <SelectTrigger aria-label="Ordenar por" className="h-10 w-full">
                        <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                        {PORTFOLIO_ORDERS.map((ordem) => (
                            <SelectItem key={ordem} value={ordem}>
                                {PORTFOLIO_ORDER_LABELS[ordem]}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
            </FilterGroup>
        </ListFilters>
    )
}
