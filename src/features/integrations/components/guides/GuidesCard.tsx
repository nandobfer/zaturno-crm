"use client"

import { AnimatePresence, motion } from "framer-motion"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { urlFilterCodecs, useUrlFilters, type UrlFilterSchema } from "@/features/cadastros/hooks/useUrlFilters"
import { useGuidesRealtime, type GuideSituation } from "@/features/guides/hooks/useGuidesAdmin"
import { cardMotion } from "@nandobfer/integracoes/react"
import { GuidesList } from "./GuidesList"
import { GuideDetailView } from "./GuideDetailView"

const SITUATIONS = ["todos", "ativos", "inativos", "arquivados"] as const satisfies readonly GuideSituation[]
const DEFAULTS: { guia: string; situacao: GuideSituation } = { guia: "", situacao: "todos" }
const SCHEMA: UrlFilterSchema<typeof DEFAULTS> = { guia: urlFilterCodecs.string(), situacao: urlFilterCodecs.string<GuideSituation>(SITUATIONS) }

/**
 * Integração "Guias" (ZC-24): guias de primeiros passos por tela, falados pelo agente assistente. Lista (filtro na
 * URL) e o guia aberto (`?guia=`), com rascunho, destaques, prévia, publicação versionada, histórico e "Tornar ativa".
 * Sem `integrations.guides.edit`, tudo fica somente leitura.
 */
export function GuidesCard() {
    const { can } = usePermissions()
    const allowed = can("integrations.guides.view")
    const canEdit = can("integrations.guides.edit")
    const [filters, setFilters] = useUrlFilters(DEFAULTS, SCHEMA)
    useGuidesRealtime(allowed)
    if (!allowed) return null

    return (
        <motion.div {...cardMotion} transition={{ ...cardMotion.transition, delay: 0.05 }}>
            <AnimatePresence mode="wait" initial={false}>
                {filters.guia ? (
                    <motion.div key={`guia-${filters.guia}`} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }} transition={{ duration: 0.18 }}>
                        <GuideDetailView id={filters.guia} canEdit={canEdit} onBack={() => setFilters((current) => ({ ...current, guia: "" }))} />
                    </motion.div>
                ) : (
                    <motion.div key="lista" initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 12 }} transition={{ duration: 0.18 }}>
                        <GuidesList situacao={filters.situacao} onSituacao={(situacao) => setFilters((current) => ({ ...current, situacao }))} canEdit={canEdit} onOpen={(id) => setFilters((current) => ({ ...current, guia: id }))} />
                    </motion.div>
                )}
            </AnimatePresence>
        </motion.div>
    )
}
