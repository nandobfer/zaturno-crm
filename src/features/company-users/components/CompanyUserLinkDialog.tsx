"use client"

import { Link2 } from "lucide-react"
import { Modal } from "@/components/zaturno/modal"
import { useCompanyUserOptions, useUpdateCompanyLink } from "../hooks/useCompanyUsers"
import type { CompanyUserDto } from "../types"
import { CompanyUserLinkForm } from "./CompanyUserLinkForm"

interface CompanyUserLinkDialogProps {
    user: CompanyUserDto | null
    onOpenChange: (open: boolean) => void
}

/** Editar o vínculo com esta empresa: perfis, regionais e filiais dela (os dados da pessoa não mudam aqui). */
export function CompanyUserLinkDialog({ user, onOpenChange }: CompanyUserLinkDialogProps) {
    const open = user !== null
    const options = useCompanyUserOptions(open)
    const save = useUpdateCompanyLink(user?.id ?? null)
    return (
        <Modal open={open} onOpenChange={onOpenChange} title="Editar vínculo" icon={Link2} description={user ? `${user.nome} · ${user.email}` : undefined} className="max-h-[90vh] max-w-2xl">
            <div className="-mx-300 max-h-[70vh] overflow-y-auto px-300 py-2">
                {user && (
                    <CompanyUserLinkForm
                        key={user.id}
                        initial={{ cargos: user.cargos.map((cargo) => cargo.id), filiais: user.filiais, regionais: user.regionais }}
                        options={options.data}
                        isLoading={options.isLoading}
                        submitLabel="Salvar vínculo"
                        saving={save.isPending}
                        onCancel={() => onOpenChange(false)}
                        onSubmit={async (input) => {
                            const saved = await save.mutateAsync(input).catch(() => null)
                            if (saved) onOpenChange(false)
                            return Boolean(saved)
                        }}
                    />
                )}
            </div>
        </Modal>
    )
}
