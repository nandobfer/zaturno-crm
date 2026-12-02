import type { ReactNode } from "react"
import Link from "next/link"
import { ZaturnoLogoLink } from "@/components/brand/ZaturnoLogoLink"
import { PAGE_GUTTER_X } from "@/components/crm/page-gutter"
import { cn } from "@/lib/utils"
import { DATA_DELETION_PATH, PRIVACY_PATH, TERMS_PATH } from "../constants"

const link = "text-body text-brand underline underline-offset-2 hover:opacity-80"

/**
 * Casca das páginas públicas de documentos (`/termos`, `/privacidade`, ZC-9, e `/exclusao-de-dados`, ZC-80): clima
 * escuro da plataforma, largura toda com o respiro padrão, logo que volta para `/` e a navegação entre os documentos.
 */
export function PublicDocumentShell({ title, subtitle, children }: { title: string; subtitle?: ReactNode; children: ReactNode }) {
    return (
        <main data-theme="dark" data-brand="zaturno" style={{ colorScheme: "dark" }} className={cn("min-h-screen w-full bg-surface py-600 text-default", PAGE_GUTTER_X)}>
            <div className="flex w-full flex-col gap-400">
                <ZaturnoLogoLink variant="crm" tone="negative" height={32} linkClassName="self-start" />
                <header className="flex flex-col gap-100">
                    <h1 className="text-heading-xlarge text-default">{title}</h1>
                    {subtitle && <p className="text-body text-subtle">{subtitle}</p>}
                </header>
                <article className="rounded-300 border border-default bg-surface-raised p-300 sm:p-400">{children}</article>
                <nav aria-label="Documentos" className="flex flex-wrap gap-300">
                    <Link href={TERMS_PATH} className={link}>
                        Termos de uso
                    </Link>
                    <Link href={PRIVACY_PATH} className={link}>
                        Política de privacidade
                    </Link>
                    <Link href={DATA_DELETION_PATH} className={link}>
                        Exclusão de dados
                    </Link>
                    <Link href="/" className={link}>
                        Página inicial
                    </Link>
                </nav>
            </div>
        </main>
    )
}
