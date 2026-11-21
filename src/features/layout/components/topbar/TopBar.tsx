"use client"

import type { ReactNode, Ref } from "react"
import Link from "next/link"
import { Bell, Menu } from "lucide-react"
import { ZaturnoLogo } from "@/components/brand/ZaturnoLogo"
import { CompanySwitcher } from "../CompanySwitcher"
import { CompanySeal } from "./CompanySeal"
import { HelpButton } from "./HelpButton"
import { InDevelopmentButton } from "./InDevelopmentButton"
import { UserMenu } from "./UserMenu"
import { APP_HOME_PATH } from "@/lib/auth/paths"

export interface TopBarCompany {
    slug: string
    name: string
    logoUrl: string | null
    icone?: string
}

interface TopBarProps {
    /** CRM aberto; ausente no hub e na administração. */
    company?: TopBarCompany
    /** Menu lateral (gaveta abaixo de 1024px). Sem `onOpenMenu`, o botão não aparece (telas de bloqueio). */
    menuButtonRef?: Ref<HTMLButtonElement>
    onOpenMenu?: () => void
    menuOpen?: boolean
    menuId?: string
    /** Ações extras antes das notificações (ex.: "Visualizar como"). */
    actions?: ReactNode
    /** Sino dos alertas (#166), só dentro de um CRM e com `alerts.view`; sem ele, o sino fica sem função. */
    notifications?: ReactNode
}

const separator = (
    <span aria-hidden className="text-border">
        /
    </span>
)

/**
 * Barra superior da moldura (#188): 64px, neutra (branca no claro, escura no Escuro); no tema Padrão, fora de um
 * CRM, fica no verde do painel da plataforma (`.crm-topbar` em crm.css, ZC-3). Fora de um CRM, o
 * logo Zaturno (só o símbolo no celular) leva ao hub; dentro, símbolo / selo + seletor de CRM (o caminho fica
 * no topo da tela). À direita: notificações, ajuda, um divisor e o menu do usuário. Abaixo de 1024px, o botão
 * abre o menu.
 */
export function TopBar({ company, menuButtonRef, onOpenMenu, menuOpen, menuId, actions, notifications }: TopBarProps) {
    return (
        <header className="crm-topbar relative z-30 flex h-16 shrink-0 items-center gap-3 border-b border-border bg-card px-3 shadow-sm md:px-4">
            <div className="flex min-w-0 items-center gap-2">
                {onOpenMenu && (
                <button
                    ref={menuButtonRef}
                    type="button"
                    onClick={onOpenMenu}
                    className="rounded-[6px] p-2 text-muted-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:hidden"
                    aria-label="Abrir menu"
                    aria-expanded={menuOpen}
                    aria-controls={menuId}
                >
                    <Menu className="h-5 w-5" />
                </button>
                )}
                {company ? (
                    <div className="flex min-w-0 items-center gap-2">
                        <Link href={APP_HOME_PATH} aria-label="Início do hub" className="shrink-0 rounded-[6px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                            <ZaturnoLogo variant="symbol" tone="auto" height={32} />
                        </Link>
                        {separator}
                        <CompanySeal logoUrl={company.logoUrl} icone={company.icone} />
                        <CompanySwitcher currentSlug={company.slug} currentName={company.name} />
                    </div>
                ) : (
                    <Link href={APP_HOME_PATH} aria-label="Zaturno: início do hub" className="shrink-0 rounded-[6px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                        <span className="md:hidden">
                            <ZaturnoLogo variant="symbol" tone="auto" height={32} />
                        </span>
                        <span className="hidden md:block">
                            <ZaturnoLogo variant="horizontal" tone="auto" height={30} />
                        </span>
                    </Link>
                )}
            </div>

            <div className="ml-auto flex shrink-0 items-center gap-1">
                {actions}
                {notifications ?? <InDevelopmentButton label="Notificações" icon={Bell} />}
                <HelpButton />
                <span aria-hidden className="mx-2 h-8 w-px bg-border" />
                <UserMenu />
            </div>
        </header>
    )
}
