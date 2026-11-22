"use client"

import { AnimatePresence, motion } from "framer-motion"
import { adminCompanyTarget, useBranches, useRegions } from "@/features/companies/hooks/useCompanies"
import type { BranchDto, CompanyDto, RegionDto } from "@/features/companies/types"
import type { AssignableRole } from "../hooks/useUsersAdmin"
import { CompanyRolePicker } from "./CompanyRolePicker"
import { CompanySeal } from "@/features/layout/components/topbar/CompanySeal"
import { directSelectionCount, groupBranchesByRegion, toggleRegionLink } from "../utils/link-groups"

export interface CompanyLinkValue {
    companyId: string
    filiais: string[]
    regionais: string[]
    /** Perfis nesta empresa (ZC-17); vazio = usa os perfis globais. */
    cargos?: string[]
}

interface UserCompanyLinksProps {
    companies: CompanyDto[]
    value: CompanyLinkValue[]
    disabled?: boolean
    onChange: (value: CompanyLinkValue[]) => void
    /** Perfis atribuíveis: mostram "Perfis nesta empresa" em cada empresa marcada. */
    roles?: AssignableRole[]
    /** Os perfis por empresa ficam só leitura (ex.: o próprio usuário). */
    rolesReadOnly?: boolean
}

const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((item) => item !== id) : [...list, id])

const CHECKBOX = "h-4 w-4 accent-primary"

/** Filiais e regionais da empresa pelas rotas da Administração. */
function AdminLinkChecklist({ link, disabled, onChange }: { link: CompanyLinkValue; disabled?: boolean; onChange: (next: CompanyLinkValue) => void }) {
    const { data: branches = [], isLoading } = useBranches(adminCompanyTarget(link.companyId))
    const { data: regions = [], isLoading: loadingRegions } = useRegions(adminCompanyTarget(link.companyId))
    return <LinkChecklist link={link} branches={branches} regions={regions} isLoading={isLoading || loadingRegions} disabled={disabled} onChange={onChange} />
}

export interface LinkChecklistProps<T extends CompanyLinkValue> {
    link: T
    branches: BranchDto[]
    regions: RegionDto[]
    isLoading?: boolean
    disabled?: boolean
    onChange: (next: T) => void
}

/**
 * Árvore empresa → regional → filiais: marcar a regional cobre as filiais dela (inclusive as novas). Recebe os
 * dados por propriedade: a Administração e a tela Usuários da empresa (ZC-17) buscam cada uma pela sua rota.
 */
export function LinkChecklist<T extends CompanyLinkValue>({ link, branches, regions, isLoading, disabled, onChange }: LinkChecklistProps<T>) {
    if (isLoading) return <p className="pl-7 text-xs text-muted-foreground">Carregando filiais…</p>
    if (branches.length === 0 && regions.length === 0) return <p className="pl-7 text-xs text-muted-foreground">Empresa sem filiais cadastradas.</p>
    const groups = groupBranchesByRegion(branches, regions, link.regionais)
    const flat = groups.length === 1 && groups[0]!.region === null

    return (
        <div className="space-y-2.5 pl-7">
            {groups.map((group) => {
                const { region, selectable, covers, branches: items } = group
                const linked = !!region && link.regionais.includes(region.id)
                const direct = directSelectionCount(group, link.filiais)
                // Todas marcadas uma a uma ≠ regional: a regional também inclui as filiais futuras.
                const allByHand = !!region?.ativa && !linked && items.length > 0 && direct === items.length
                return (
                    <div key={region?.id ?? "sem-regional"} className="space-y-1.5">
                        {region ? (
                            <div className="space-y-1">
                                <label className="flex items-center gap-2 text-xs font-medium">
                                    {selectable && (
                                        <input
                                            type="checkbox"
                                            className={CHECKBOX}
                                            checked={linked}
                                            // Parcial (–): filiais marcadas uma a uma, sem vínculo com a regional.
                                            ref={(input) => void (input && (input.indeterminate = !linked && direct > 0))}
                                            aria-checked={!linked && direct > 0 ? "mixed" : linked}
                                            disabled={disabled}
                                            onChange={() => onChange(toggleRegionLink(link, group))}
                                        />
                                    )}
                                    <span className="font-mono">{region.codigo}</span>
                                    <span className="truncate">
                                        {region.nome}
                                        {region.ativa ? "" : " (inativa)"}
                                    </span>
                                    <span className="shrink-0 font-normal text-muted-foreground">
                                        · {items.length} {items.length === 1 ? "filial" : "filiais"}
                                    </span>
                                </label>
                                <AnimatePresence initial={false}>
                                    {allByHand && (
                                        <motion.p
                                            initial={{ opacity: 0, height: 0 }}
                                            animate={{ opacity: 1, height: "auto" }}
                                            exit={{ opacity: 0, height: 0 }}
                                            transition={{ duration: 0.2 }}
                                            className="overflow-hidden pl-6 text-[11px] text-muted-foreground"
                                        >
                                            Todas as filiais marcadas. Marque a regional para incluir também as futuras.
                                        </motion.p>
                                    )}
                                </AnimatePresence>
                            </div>
                        ) : (
                            !flat && <p className="text-xs font-medium text-muted-foreground">Sem regional</p>
                        )}
                        <div className={`grid gap-1.5 sm:grid-cols-2 ${flat ? "" : "border-l border-border pl-4 ml-2"}`}>
                            {items.map((branch) => (
                                <label key={branch.id} className="flex items-center gap-2 text-xs">
                                    <input
                                        type="checkbox"
                                        className={CHECKBOX}
                                        checked={covers || link.filiais.includes(branch.id)}
                                        disabled={disabled || covers}
                                        onChange={() => onChange({ ...link, filiais: toggle(link.filiais, branch.id) })}
                                    />
                                    <span className="font-mono">{branch.codigo}</span>
                                    <span className="truncate text-muted-foreground">{branch.nome}</span>
                                    {covers && <span className="shrink-0 text-[10px] text-primary">pela regional</span>}
                                </label>
                            ))}
                            {region && items.length === 0 && <p className="text-xs text-muted-foreground">Nenhuma filial nesta regional ainda.</p>}
                        </div>
                    </div>
                )
            })}
        </div>
    )
}

/**
 * Vínculos do usuário: empresas que acessa e, opcionalmente, regionais e filiais dentro de cada
 * empresa. Sem filial nem regional marcada, cargos com escopo de filial não veem dados daquela empresa.
 */
export function UserCompanyLinks({ companies, value, disabled, onChange, roles, rolesReadOnly }: UserCompanyLinksProps) {
    const toggleCompany = (companyId: string) => {
        const linked = value.some((link) => link.companyId === companyId)
        onChange(linked ? value.filter((link) => link.companyId !== companyId) : [...value, { companyId, filiais: [], regionais: [], cargos: [] }])
    }
    const update = (companyId: string, next: CompanyLinkValue) => onChange(value.map((item) => (item.companyId === companyId ? next : item)))

    return (
        <div className="space-y-3">
            {companies.length === 0 && <p className="text-xs text-muted-foreground">Nenhuma empresa cadastrada.</p>}
            {companies.map((company) => {
                const link = value.find((item) => item.companyId === company.id)
                return (
                    <div key={company.id} className="space-y-2 rounded-md border border-border p-3">
                        <label className="flex items-center gap-2 text-sm font-medium">
                            <input type="checkbox" className="h-4 w-4 accent-primary" checked={!!link} disabled={disabled} onChange={() => toggleCompany(company.id)} />
                            <CompanySeal logoUrl={company.logoUrl} icone={company.icone} color={company.corPrimaria} size="sm" />
                            {company.nome}
                            {!company.ativa && <span className="text-xs font-normal text-muted-foreground">(inativa)</span>}
                        </label>
                        <AnimatePresence initial={false}>
                            {link && (
                                <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="space-y-3 overflow-hidden">
                                    {roles && (
                                        <CompanyRolePicker
                                            label="Perfis nesta empresa"
                                            hint="Vazio = usa os perfis globais. Com perfis aqui, só eles valem nesta empresa."
                                            roles={roles}
                                            value={link.cargos ?? []}
                                            disabled={disabled || rolesReadOnly}
                                            onChange={(cargos) => update(company.id, { ...link, cargos })}
                                        />
                                    )}
                                    <AdminLinkChecklist link={link} disabled={disabled} onChange={(next) => update(company.id, next)} />
                                </motion.div>
                            )}
                        </AnimatePresence>
                    </div>
                )
            })}
        </div>
    )
}
