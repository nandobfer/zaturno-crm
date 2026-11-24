"use client"

import { useEffect, useState, type ReactNode } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Bot, Building2, MapPin, Search, Smartphone, User, UserCheck } from "lucide-react"
import { Input } from "@/components/ui/input"
import { CadastroMultiSelect } from "@/features/cadastros/components/CadastroMultiSelect"
import { urlFilterCodecs, type UrlFilterSchema } from "@/features/cadastros/hooks/useUrlFilters"
import type { CompanyBranchOption, CompanyMemberOption } from "@/features/companies/hooks/useCompanyDirectory"
import { cn } from "@/lib/utils"
import { AnimatedNumber } from "@/components/motion/AnimatedNumber"
import { CONVERSATION_FILTERS } from "../schemas"
import type { ConversationFilter, ConversationListFilters } from "../hooks/useConversations"
import { AGENT_FILTER_LABELS, AGENT_FILTERS } from "@/features/sales-agent/constants"

export const CONVERSATION_FILTER_SCHEMA: UrlFilterSchema<ConversationListFilters> = {
    busca: urlFilterCodecs.string(),
    filtro: urlFilterCodecs.string(CONVERSATION_FILTERS),
    filial: urlFilterCodecs.strings(),
    responsavel: urlFilterCodecs.strings(),
    numero: urlFilterCodecs.strings(),
    agente: urlFilterCodecs.string(["", ...AGENT_FILTERS] as const),
    minhas: urlFilterCodecs.string(["", "1"] as const),
    cidade: urlFilterCodecs.strings(),
}

const CHIPS: Array<{ value: ConversationFilter; label: string }> = [
    { value: "todas", label: "Todas" },
    { value: "nao_lidas", label: "Não lidas" },
    { value: "cotacoes", label: "Cotações" },
    { value: "janela_expirada", label: "24h expirada" },
    { value: "bolsao", label: "Bolsão" },
]

interface ConversationFiltersProps {
    values: ConversationListFilters
    onChange: (values: ConversationListFilters) => void
    branches: CompanyBranchOption[]
    members: CompanyMemberOption[]
    /** Filtros em cascata só para quem vê além da própria carteira. */
    showScopeFilters: boolean
    /** Chip "Bolsão" (só com `conversations.bolsao`), o total no escopo e nos filtros e as cidades do Bolsão. */
    bolsao: { visible: boolean; total: number | null; cidades?: string[] }
    /** Ação ao lado da busca (ex.: "Nova conversa"). */
    action?: ReactNode
    /** Filtro "Com o agente" (só com o Agente Vendedor em uso na empresa). */
    showAgentFilter?: boolean
    /** Números de WhatsApp da empresa (ZC-37): o filtro por número aparece com mais de um. */
    numbers?: ReadonlyArray<{ id: string; titulo: string; ativo: boolean }>
}

const chipClass = (active: boolean) =>
    cn("inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium transition-colors", active ? "bg-primary text-primary-foreground" : "bg-wa-panel text-wa-muted hover:text-wa-text")

/** Busca (nome, contato ou telefone), chips, número de WhatsApp (com mais de um) e filtros em cascata filial → responsável. */
export function ConversationFilters({ values, onChange, branches, members, showScopeFilters, bolsao, action, showAgentFilter = false, numbers = [] }: ConversationFiltersProps) {
    const [term, setTerm] = useState(values.busca)
    const set = (patch: Partial<ConversationListFilters>) => onChange({ ...values, ...patch })
    useEffect(() => {
        if (term.trim() === values.busca) return
        const timer = setTimeout(() => onChange({ ...values, busca: term.trim() }), 350)
        return () => clearTimeout(timer)
    }, [term, values, onChange])

    // Cascata: com filial escolhida, o responsável se limita aos membros dessas filiais.
    const scopedMembers = values.filial.length ? members.filter((member) => member.filiais.some((id) => values.filial.includes(id))) : members
    const changeBranches = (filial: string[]) => {
        const allowed = new Set(filial.length ? members.filter((m) => m.filiais.some((id) => filial.includes(id))).map((m) => m.id) : members.map((m) => m.id))
        set({ filial, responsavel: values.responsavel.filter((id) => id === "sem" || allowed.has(id)) })
    }

    return (
        <div className="space-y-2 border-b border-wa-border bg-wa-in px-3 py-2">
            <div className="flex items-center gap-1.5">
                <div className="relative min-w-0 flex-1">
                    <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-wa-icon" aria-hidden />
                    <Input value={term} onChange={(event) => setTerm(event.target.value)} placeholder="Buscar nome, contato ou telefone" aria-label="Buscar conversas" className="h-9 border-0 bg-wa-panel pl-8" />
                </div>
                {action}
            </div>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrar conversas">
                {CHIPS.filter((chip) => chip.value !== "bolsao" || bolsao.visible).flatMap((chip) => [
                    <button
                        key={chip.value}
                        type="button"
                        aria-pressed={values.filtro === chip.value}
                        // "Minhas" e "Bolsão" se excluem (conversa do Bolsão não tem responsável). Sair do Bolsão
                        // limpa a cidade (o filtro só existe nele).
                        onClick={() => set({ filtro: chip.value, ...(chip.value === "bolsao" ? { minhas: "" } : { cidade: [] }) })}
                        className={cn(
                            "inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium transition-colors",
                            values.filtro === chip.value ? "bg-primary text-primary-foreground" : "bg-wa-panel text-wa-muted hover:text-wa-text",
                        )}
                    >
                        {chip.label}
                        {chip.value === "bolsao" && bolsao.total !== null && (
                            <AnimatedNumber value={bolsao.total} className="tabular-nums font-semibold" />
                        )}
                    </button>,
                    // "Minhas" logo depois de "Todas": alterna e combina com os demais chips.
                    ...(chip.value === "todas"
                        ? [
                              <button
                                  key="minhas"
                                  type="button"
                                  aria-pressed={values.minhas === "1"}
                                  onClick={() => set(values.minhas ? { minhas: "" } : { minhas: "1", ...(values.filtro === "bolsao" ? { filtro: "todas" as const, cidade: [] } : {}) })}
                                  className={chipClass(values.minhas === "1")}
                              >
                                  <UserCheck className="h-3 w-3" aria-hidden /> Minhas
                              </button>,
                          ]
                        : []),
                ])}
                {showAgentFilter && (
                    <button type="button" aria-pressed={Boolean(values.agente)} onClick={() => set({ agente: values.agente ? "" : "todas" })} className={chipClass(Boolean(values.agente))}>
                        <Bot className="h-3 w-3" aria-hidden /> Com o agente
                    </button>
                )}
            </div>
            {/* Cidade do cliente no Bolsão (issue #245): várias, só com o chip Bolsão. */}
            <AnimatePresence initial={false}>
                {bolsao.visible && values.filtro === "bolsao" && (
                    <motion.div key="cidade" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.18 }} className="overflow-hidden">
                        <CadastroMultiSelect
                            className="h-8 w-full"
                            options={(bolsao.cidades ?? []).map((city) => ({ value: city, label: city }))}
                            selected={values.cidade}
                            onSelect={(cidade) => set({ cidade })}
                            placeholder="Todas as cidades"
                            icon={MapPin}
                            searchable
                            searchPlaceholder="Buscar cidade..."
                        />
                    </motion.div>
                )}
            </AnimatePresence>
            <AnimatePresence initial={false}>
                {showAgentFilter && values.agente && (
                    <motion.div key="agent" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.18 }} className="flex flex-wrap gap-1.5 overflow-hidden" role="group" aria-label="Conversas com o agente">
                        {AGENT_FILTERS.map((value) => (
                            <button key={value} type="button" aria-pressed={values.agente === value} onClick={() => set({ agente: value })} className={chipClass(values.agente === value)}>
                                {AGENT_FILTER_LABELS[value]}
                            </button>
                        ))}
                    </motion.div>
                )}
            </AnimatePresence>
            {numbers.length > 1 && (
                <CadastroMultiSelect
                    className="h-8 w-full"
                    options={numbers.map((number) => ({ value: number.id, label: number.ativo ? number.titulo : `${number.titulo} (desativado)` }))}
                    selected={values.numero}
                    onSelect={(numero) => set({ numero })}
                    placeholder="Todos os números"
                    icon={Smartphone}
                />
            )}
            {showScopeFilters && (
                <div className="flex flex-wrap gap-1.5">
                    {branches.length > 1 && (
                        <CadastroMultiSelect
                            className="h-8 min-w-[130px] flex-1"
                            options={branches.map((branch) => ({ value: branch.id, label: `${branch.cidade || branch.nome} (${branch.uf})` }))}
                            selected={values.filial}
                            onSelect={changeBranches}
                            placeholder="Todas as filiais"
                            icon={Building2}
                        />
                    )}
                    <CadastroMultiSelect
                        className="h-8 min-w-[130px] flex-1"
                        options={[{ value: "sem", label: "Sem responsável" }, ...scopedMembers.map((member) => ({ value: member.id, label: member.nome }))]}
                        selected={values.responsavel}
                        onSelect={(responsavel) => set({ responsavel })}
                        placeholder="Todos os responsáveis"
                        icon={User}
                    />
                </div>
            )}
        </div>
    )
}
