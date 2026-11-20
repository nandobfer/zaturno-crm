"use client"

import { useState } from "react"
import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { AnimatePresence, motion } from "framer-motion"
import { ArrowRightLeft, Building2, History } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { fadeUp } from "@/components/motion/presets"
import { useCompanyHasBranches } from "@/features/companies/hooks/useCompanyDirectory"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import type { ClientDetailDto } from "../types"
import { ClientBranchDialog } from "./ClientBranchDialog"

/** Quem pode trocar a filial deste cliente: `clients.branch.edit`, em empresa com filiais. */
function useCanChangeBranch() {
    const { can } = usePermissions()
    const hasBranches = useCompanyHasBranches()
    return can("clients.branch.edit") && hasBranches.data === true
}

/** Botão "Trocar filial" (ao lado de "Editar dados"), que abre o `ClientBranchDialog`. */
export function ClientBranchButton({ client, className }: { client: ClientDetailDto; className?: string }) {
    const canChange = useCanChangeBranch()
    const [changing, setChanging] = useState(false)
    if (!canChange) return null
    return (
        <>
            <Button size="sm" className={className} onClick={() => setChanging(true)}>
                <ArrowRightLeft className="h-3.5 w-3.5" aria-hidden /> Trocar filial
            </Button>
            <ClientBranchDialog client={client} open={changing} onOpenChange={setChanging} />
        </>
    )
}

/** Filial na ficha do cliente: o nome e, embaixo, a última troca manual (quem, quando e o motivo). */
export function ClientBranchField({ client, className }: { client: ClientDetailDto; className?: string }) {
    const canChange = useCanChangeBranch()
    if (!client.filialId && !canChange) return null
    const alteracao = client.filialAlteracao

    return (
        <div className={className}>
            <div className="flex items-center gap-2">
                <Building2 className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                <span>{client.filialNome ?? (client.filialId ? "—" : "Sem filial")}</span>
            </div>
            <AnimatePresence initial={false}>
                {alteracao && (
                    <motion.p key={alteracao.em} variants={fadeUp} initial="hidden" animate="visible" exit="exit" className="mt-1 flex items-start gap-1.5 pl-6 text-xs text-muted-foreground">
                        <History className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
                        <span>
                            Alterada {alteracao.por ? `por ${alteracao.por} ` : ""}em {format(new Date(alteracao.em), "dd/MM/yyyy", { locale: ptBR })}: “{alteracao.motivo}”
                        </span>
                    </motion.p>
                )}
            </AnimatePresence>
        </div>
    )
}
