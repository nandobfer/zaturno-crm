"use client"

import { motion } from "framer-motion"
import { TriangleAlert } from "lucide-react"
import { COMPANY_BRAND_ATTRIBUTE, companyThemeStyle, resolveTheme } from "@/lib/companies/theme"
import type { CompanyMenu } from "@/lib/companies/identity"
import { senderRoleName } from "@/features/conversations/utils/sender-profile"
import { useCurrentUser } from "@/features/users/hooks/useCurrentUser"
import type { CompanyCoverDto } from "../types"
import { CompanyBrandCard } from "./hub/CompanyBrandCard"
import { CompanyFramePreview } from "./theme/CompanyFramePreview"

interface CompanyThemePreviewProps {
    nome: string
    corPrimaria: string
    logoUrl: string | null
    icone: string
    descricao: string
    menu: CompanyMenu
    capa: CompanyCoverDto | null
}

/**
 * Prévia ao vivo da aba Tema (#189): o cartão do hub como vai aparecer (com o cargo de quem edita e um alcance de
 * exemplo) e a moldura nos três temas, com as cores digitadas. Avisa quando a cor foi ajustada ou é inválida.
 */
export function CompanyThemePreview({ nome, corPrimaria, logoUrl, icone, descricao, menu, capa }: CompanyThemePreviewProps) {
    const theme = resolveTheme({ primaria: corPrimaria })
    const { data: me } = useCurrentUser()
    const cargo = me ? senderRoleName(me.cargos) : null

    return (
        <section aria-label="Prévia da identidade visual" className="space-y-3">
            <p className="text-sm font-medium">Prévia</p>
            <motion.div key={theme.primary} initial={{ opacity: 0.6 }} animate={{ opacity: 1 }} transition={{ duration: 0.2 }} className="space-y-3">
                <CompanyBrandCard company={{ nome: nome || "Nome do CRM", descricao, icone, logoUrl, corPrimaria, capa, cargo, alcance: "Todas as filiais" }} />
                <div data-brand={COMPANY_BRAND_ATTRIBUTE} style={companyThemeStyle({ primaria: corPrimaria })}>
                    <CompanyFramePreview nome={nome} logoUrl={logoUrl} icone={icone} menu={menu} />
                </div>
            </motion.div>
            {theme.platform && (
                <p className="flex items-center gap-1.5 text-xs text-warning">
                    <TriangleAlert className="h-3.5 w-3.5" aria-hidden />
                    Cor inválida: a paleta da plataforma será usada.
                </p>
            )}
            {theme.adjusted && <p className="text-xs text-muted-foreground">Ajustada para {theme.primary} no tema claro</p>}
        </section>
    )
}
