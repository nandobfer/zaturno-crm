"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Checkbox } from "@/components/zaturno/checkbox"
import { Icon } from "@/components/zaturno/icons/icon"
import { getColor } from "@/lib/constants/color-palette"
import { cn } from "@/lib/zaturno/utils"
import type { AccessOptionsDto, CourseAccessDto, CourseAccessExceptionDto } from "../types"
import { cellState, companyMarked, companyReading, type CellState } from "../utils/access-matrix"

type Company = AccessOptionsDto["companies"][number]
type Role = AccessOptionsDto["roles"][number]

const TH = "sticky left-0 z-10 border-t border-default bg-surface-raised px-3 py-2.5 text-left align-middle font-normal"
const FADE = { initial: { opacity: 0, scale: 0.6 }, animate: { opacity: 1, scale: 1 }, exit: { opacity: 0, scale: 0.6 }, transition: { duration: 0.15 } }

/**
 * Quadrado da grade. Com empresa e perfil liberados é um botão de alternância: preenchido na cor do perfil quando a pessoa
 * vê o curso (clicar bloqueia o perfil só nesta empresa) e tracejado com o ícone de bloqueio quando há exceção (clicar devolve
 * o acesso). Sem empresa ou perfil liberado não há o que escolher: quadrado tracejado, sem clique.
 */
function Cell({ state, color, label, offHint, onToggle }: { state: CellState; color: string; label: string; offHint: string; onToggle: () => void }) {
    if (state === "off") {
        return <span aria-hidden="true" data-cell-state="off" title={offHint} className="mx-auto block size-5.5 rounded-md border border-dashed border-default opacity-60" />
    }
    return (
        <button
            type="button"
            aria-pressed={state === "granted"}
            aria-label={label}
            data-cell-state={state}
            onClick={onToggle}
            className={cn(
                "mx-auto flex size-7 items-center justify-center rounded-md transition-colors duration-fast ease-standard",
                "hover:bg-neutral-subtle-hovered focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-focused",
            )}
        >
            <span aria-hidden="true" className={cn("relative flex size-5.5 items-center justify-center rounded-md border", state === "blocked" ? "border-dashed" : "border-transparent")} style={state === "blocked" ? { borderColor: color, color } : undefined}>
                <AnimatePresence initial={false}>
                    {state === "granted" && <motion.span key="fill" className="absolute -inset-px rounded-md" style={{ backgroundColor: color }} {...FADE} />}
                    {state === "blocked" && (
                        <motion.span key="ban" className="flex" {...FADE}>
                            <Icon name="ban" size="sm" />
                        </motion.span>
                    )}
                </AnimatePresence>
            </span>
        </button>
    )
}

interface AccessCompanyRowProps {
    company: Company
    roles: Role[]
    allRoles: Role[]
    access: CourseAccessDto
    selected: string[]
    excecoes: CourseAccessExceptionDto[]
    onToggle: (company: Company, marcado: boolean) => void
    /** `marcado: false` bloqueia o perfil nesta empresa; `true` devolve o acesso. */
    onToggleCell: (company: Company, role: Role, marcado: boolean) => void
}

/** Linha de uma empresa: caixa com o nome (bloqueada com "Todas as empresas" ligada) e um quadrado por perfil. */
export function AccessCompanyRow({ company, roles, allRoles, access, selected, excecoes, onToggle, onToggleCell }: AccessCompanyRowProps) {
    return (
        <tr data-company-row={company.id}>
            <th scope="row" className={TH}>
                <Checkbox
                    label={company.nome}
                    helperText={company.ativa ? undefined : "Empresa inativa."}
                    checked={companyMarked(access, company.id)}
                    disabled={access.todas}
                    onCheckedChange={(checked) => onToggle(company, checked === true)}
                />
                <span className="sr-only">{companyReading(access, selected, excecoes, company, allRoles)}</span>
            </th>
            {roles.map((role) => {
                const state = cellState(access, selected, excecoes, company, role)
                return (
                    <td key={role.id} className="border-t border-default px-2 py-2 text-center align-middle">
                        <Cell state={state} color={getColor(role.cor).hex} label={`${company.nome} · ${role.nome}`} offHint={company.ativa ? "Libere a empresa e o perfil para escolher" : "Empresa inativa: ninguém vê o curso por ela"} onToggle={() => onToggleCell(company, role, state === "blocked")} />
                    </td>
                )
            })}
        </tr>
    )
}
