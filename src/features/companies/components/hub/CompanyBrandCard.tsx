import Link from "next/link"
import { ArrowRight, MapPin, Wallet } from "lucide-react"
import { cn } from "@/lib/utils"
import { COMPANY_BRAND_ATTRIBUTE, companyThemeStyle } from "@/lib/companies/theme"
import { CompanySeal } from "@/features/layout/components/topbar/CompanySeal"
import type { CompanyCoverDto } from "../../types"

export interface CompanyBrandCardData {
    nome: string
    descricao: string
    icone: string
    logoUrl: string | null
    corPrimaria: string
    capa: CompanyCoverDto | null
    /** Cargo ativo mais alto de quem vê. */
    cargo: string | null
    alcance: string
}

interface CompanyBrandCardProps {
    company: CompanyBrandCardData
    /** Destino do cartão; ausente na prévia do cadastro (o cartão não navega). */
    href?: string
    className?: string
}

/**
 * Cartão de marca do CRM no hub (#190) e na prévia da aba Tema (#189): capa 3:1 com o enquadramento salvo (sem
 * capa, um tom claro chapado da marca: 20% dela sobre o fundo do cartão, nos temas claro e escuro), selo sobre a
 * borda, cargo no canto, nome, descrição (duas linhas reservadas), alcance e "Entrar". A cor da empresa só na capa, no selo, no cargo e no botão; o resto segue a plataforma.
 */
export function CompanyBrandCard({ company, href, className }: CompanyBrandCardProps) {
    const body = (
        <>
            <div className="relative aspect-[3/1] bg-[color-mix(in_oklab,var(--sp-background-brand-bold)_20%,var(--card))]">
                <div className="absolute inset-0 overflow-hidden">
                    {company.capa && (
                        // eslint-disable-next-line @next/next/no-img-element -- URL assinada do storage (domínio configurável)
                        <img
                            src={company.capa.url}
                            alt=""
                            aria-hidden
                            style={{ objectPosition: `${company.capa.focoX}% ${company.capa.focoY}%` }}
                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
                        />
                    )}
                </div>
                {company.cargo && (
                    <span className="absolute right-3 top-3 max-w-[60%] truncate rounded-full bg-[var(--sp-brand-bold-light)] px-2.5 py-0.5 text-[11px] font-semibold text-white">
                        {company.cargo}
                    </span>
                )}
                <CompanySeal logoUrl={company.logoUrl} icone={company.icone} size="lg" className="absolute -bottom-6 left-4 ring-4 ring-card" />
            </div>
            <div className="flex flex-1 flex-col px-4 pb-4 pt-9">
                <p className="truncate text-base font-semibold text-foreground">{company.nome}</p>
                <p className="mt-0.5 line-clamp-2 min-h-10 text-sm text-muted-foreground">{company.descricao}</p>
                <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
                    {company.alcance === "Minha carteira" ? <Wallet className="h-4 w-4 shrink-0" aria-hidden /> : <MapPin className="h-4 w-4 shrink-0" aria-hidden />}
                    <span className="truncate">{company.alcance}</span>
                </p>
                <span className="mt-4 inline-flex h-9 items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors group-hover:bg-[var(--sp-background-brand-bold-hovered)]">
                    Entrar
                    <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden />
                </span>
            </div>
        </>
    )
    const shared = {
        "data-brand": COMPANY_BRAND_ATTRIBUTE,
        style: companyThemeStyle({ primaria: company.corPrimaria }),
        className: cn("group flex h-full flex-col overflow-hidden rounded-lg border border-border bg-card shadow-sm", className),
    }
    if (!href) return <div {...shared}>{body}</div>
    return (
        <Link
            href={href}
            aria-label={`Entrar em ${company.nome}`}
            {...shared}
            className={cn(shared.className, "transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring")}
        >
            {body}
        </Link>
    )
}
