import { CompanyIconGlyph } from "@/components/crm/company-icon-glyph"
import type { NavCompanyGlyph } from "../../types"

/**
 * Marca da empresa no item do menu (ZC-22): o logo do cadastro (miniatura de 20px em fundo branco) ou, sem logo, o
 * ícone escolhido no cadastro na cor do texto do menu. Decorativo: o nome vem ao lado (ou na dica, recolhido).
 */
export function SidebarCompanyGlyph({ company }: { company: NavCompanyGlyph }) {
    if (company.logoUrl) {
        return (
            // eslint-disable-next-line @next/next/no-img-element -- URL assinada do storage (domínio configurável)
            <img src={company.logoUrl} alt="" aria-hidden data-testid="sidebar-company-logo" className="h-5 w-5 shrink-0 rounded-[4px] bg-white object-contain" />
        )
    }
    return <CompanyIconGlyph icone={company.icone} className="h-5 w-5 shrink-0" />
}
