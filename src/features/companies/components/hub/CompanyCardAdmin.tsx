import Link from "next/link"
import { Pencil } from "lucide-react"
import { StatusPill } from "@/features/cadastros/components/StatusPill"
import type { HubAdminDetails } from "../../utils/company-hub"

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`

/** Dados do cadastro no cartão do hub (#12), só para quem tem `companies.view`: identificador, filiais, usuários e status. */
export function CompanyCardAdminDetails({ details }: { details: HubAdminDetails }) {
    return (
        <div data-testid="company-card-admin" className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-border pt-3 text-xs text-muted-foreground">
            <span className="truncate font-mono" title="Identificador na URL">
                /{details.slug}
            </span>
            <span className="tabular-nums">{plural(details.filiaisCount, "filial", "filiais")}</span>
            <span className="tabular-nums">{plural(details.usuariosCount, "usuário", "usuários")}</span>
            <StatusPill active={details.ativa} activeLabel="Ativa" inactiveLabel="Inativa" />
        </div>
    )
}

/** "Editar" do cartão (`companies.edit`): fica acima do link de entrada que cobre o cartão. */
export function CompanyCardEditLink({ href, nome }: { href: string; nome: string }) {
    return (
        <Link
            href={href}
            aria-label={`Editar ${nome}`}
            className="relative z-10 inline-flex h-9 shrink-0 items-center justify-center gap-2 rounded-md border border-border bg-card px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
            <Pencil className="h-4 w-4" aria-hidden />
            Editar
        </Link>
    )
}
