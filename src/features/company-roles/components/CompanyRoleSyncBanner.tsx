"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { toast } from "sonner"
import { Alert } from "@/components/zaturno/alert"
import { Button } from "@/components/zaturno/button"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { fadeUp } from "@/components/motion/presets"
import { apiErrorMessage } from "@/lib/api"
import { useCompanyRoles } from "../hooks/useCompanyRoles"
import type { CompanyRoleDto } from "../types"

interface CompanyRoleSyncBannerProps {
    role: CompanyRoleDto
    /** Quem vê pode alterar o perfil (mostra "Restaurar do global"). */
    canRestore: boolean
}

/**
 * Estado do perfil da empresa em relação ao global (ZC-26): do dono (leitura), "Sincronizado com o global" (salvar
 * aqui destaca) ou "Da empresa" (com "Restaurar do global" quando há original).
 */
export function CompanyRoleSyncBanner({ role, canRestore }: CompanyRoleSyncBannerProps) {
    const { restoreRole } = useCompanyRoles()
    const [confirming, setConfirming] = useState(false)

    const restore = async () => {
        try {
            await restoreRole.mutateAsync(role._id)
            toast.success("Perfil restaurado do global e sincronizado de novo")
        } catch (error) {
            toast.error(apiErrorMessage(error, "Não foi possível restaurar o perfil"))
            throw error
        }
    }

    return (
        <>
        <AnimatePresence mode="wait" initial={false}>
            <motion.div key={role.origem} variants={fadeUp} initial="hidden" animate="visible" exit="hidden">
                {role.origem === "dono" && (
                    <Alert appearance="information" title="Perfil do dono da empresa">
                        É o perfil de referência de quem criou a empresa. Aqui ele é só para leitura, mas pode ser dado aos usuários desta empresa — e vale só dentro dela.
                    </Alert>
                )}
                {role.origem === "sincronizado" && (
                    <Alert appearance="information" title="Sincronizado com o global">
                        Este perfil segue o perfil global{role.origemNome ? ` “${role.origemNome}”` : ""}. Ao salvar uma alteração aqui, ele passa a ser só desta empresa e deixa de acompanhar o global.
                    </Alert>
                )}
                {role.origem === "empresa" && role.origemRoleId && (
                    <Alert
                        appearance="discovery"
                        title="Da empresa"
                        actions={
                            canRestore && role.origemNome ? (
                                <Button size="sm" onClick={() => setConfirming(true)}>
                                    Restaurar do global
                                </Button>
                            ) : undefined
                        }
                    >
                        Este perfil foi alterado nesta empresa e não acompanha mais o perfil global{role.origemNome ? ` “${role.origemNome}”` : ""}.
                    </Alert>
                )}
            </motion.div>
        </AnimatePresence>
            <ConfirmDialog
                open={confirming}
                onOpenChange={setConfirming}
                title="Restaurar do global?"
                description={`As alterações feitas nesta empresa serão substituídas pelo perfil global “${role.origemNome ?? ""}”, e ele volta a acompanhar o global.`}
                confirmLabel="Restaurar"
                onConfirm={restore}
            />
        </>
    )
}
