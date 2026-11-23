"use client"

import { useMemo, useState, type KeyboardEvent } from "react"
import Link from "next/link"
import { Check, ChevronsUpDown, LayoutGrid } from "lucide-react"
import { Input } from "@/components/ui/input"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { cn } from "@/lib/utils"
import { searchCompanies, sortByRecentAccess } from "@/features/companies/utils/company-hub"
import { useCurrentUser } from "@/features/users/hooks/useCurrentUser"
import { CompanySeal } from "./topbar/CompanySeal"
import { APP_HOME_PATH } from "@/lib/auth/paths"

/** A busca do seletor aparece a partir desta quantidade de CRMs (#188). */
export const SWITCHER_SEARCH_FROM = 8

interface CompanySwitcherProps {
    currentSlug: string
    /** Nome exibido enquanto a lista carrega (vem do servidor). */
    currentName: string
}

const itemClass =
    "flex w-full items-center gap-2.5 rounded-[6px] px-2 py-1.5 text-sm text-foreground outline-none transition-colors hover:bg-muted focus-visible:bg-muted focus-visible:ring-2 focus-visible:ring-ring"

/**
 * Seletor de CRM da barra superior (#188). Trocar de CRM é navegar para outro slug: cada item é link (Ctrl+clique
 * abre em nova aba; o aviso de alterações não salvas intercepta o clique comum). Lista "Início do hub" e os CRMs
 * da pessoa, do último acessado para o mais antigo, com busca a partir de 8. Com um CRM só, mostra o nome.
 * Cada CRM com o logo da empresa ou, sem logo, o ícone na cor dela (ZC-22) e a descrição abaixo do nome (#189); o
 * atual em destaque.
 */
export function CompanySwitcher({ currentSlug, currentName }: CompanySwitcherProps) {
    const { data: me, isLoading, refetch } = useCurrentUser()
    const [open, setOpen] = useState(false)
    const [term, setTerm] = useState("")
    const companies = useMemo(() => sortByRecentAccess(me?.empresas ?? []), [me?.empresas])
    const label = companies.find((company) => company.slug === currentSlug)?.nome ?? currentName
    const shown = companies.length >= SWITCHER_SEARCH_FROM ? searchCompanies(companies, term) : companies

    if (isLoading || companies.length <= 1) return <span className="max-w-[12rem] truncate text-sm font-semibold text-foreground">{label}</span>

    // Setas passam de um link a outro da lista.
    const onListKeyDown = (event: KeyboardEvent<HTMLUListElement>) => {
        if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return
        const links = Array.from(event.currentTarget.querySelectorAll("a"))
        const index = links.indexOf(document.activeElement as HTMLAnchorElement)
        const next = links[(index + (event.key === "ArrowDown" ? 1 : -1) + links.length) % links.length]
        event.preventDefault()
        next?.focus()
    }

    return (
        <Popover
            open={open}
            onOpenChange={(next) => {
                setOpen(next)
                setTerm("")
                // O último acesso muda a cada troca de CRM: a ordem é recarregada ao abrir.
                if (next) void refetch()
            }}
        >
            <PopoverTrigger asChild>
                <button
                    type="button"
                    aria-label={`Trocar de CRM (atual: ${label})`}
                    className="group flex h-8 min-w-0 items-center gap-1.5 rounded-[6px] px-1.5 text-sm font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-muted"
                >
                    <span className="max-w-[12rem] truncate">{label}</span>
                    <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 opacity-60" aria-hidden />
                </button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-[min(320px,calc(100vw-2rem))] p-1.5">
                {companies.length >= SWITCHER_SEARCH_FROM && (
                    <Input value={term} onChange={(event) => setTerm(event.target.value)} placeholder="Buscar CRM" aria-label="Buscar CRM" className="mb-1.5 h-8" autoFocus />
                )}
                <ul aria-label="CRMs" className="max-h-[60vh] space-y-0.5 overflow-y-auto" onKeyDown={onListKeyDown}>
                    <li>
                        <Link href={APP_HOME_PATH} onClick={() => setOpen(false)} className={itemClass}>
                            <LayoutGrid className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
                            Início do hub
                        </Link>
                    </li>
                    <li aria-hidden className="mx-2 my-1 h-px bg-border" />
                    {shown.map((company) => {
                        const current = company.slug === currentSlug
                        return (
                            <li key={company.id}>
                                <Link
                                    href={`/${company.slug}`}
                                    onClick={() => setOpen(false)}
                                    aria-current={current ? "page" : undefined}
                                    className={cn(itemClass, current && "bg-[var(--sp-background-brand-subtlest)] text-[var(--sp-text-brand)] hover:bg-[var(--sp-background-brand-subtlest)]")}
                                >
                                    <CompanySeal logoUrl={company.logoUrl} icone={company.icone} color={company.corPrimaria} size="sm" />
                                    <span className="min-w-0 flex-1">
                                        <span className={cn("block truncate", current && "font-semibold")}>{company.nome}</span>
                                        {company.descricao && <span className="block truncate text-xs text-muted-foreground">{company.descricao}</span>}
                                    </span>
                                    {current && <Check className="h-4 w-4 shrink-0" aria-label="CRM atual" />}
                                </Link>
                            </li>
                        )
                    })}
                    {shown.length === 0 && <li className="px-2 py-3 text-center text-sm text-muted-foreground">Nenhum CRM encontrado.</li>}
                </ul>
            </PopoverContent>
        </Popover>
    )
}
