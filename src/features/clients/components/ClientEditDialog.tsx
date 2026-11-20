"use client"

import type { ClientDetailDto } from "../types"
import { ClientFormDialog } from "./ClientFormDialog"

interface ClientEditDialogProps {
    client: ClientDetailDto
    open: boolean
    onOpenChange: (open: boolean) => void
}

/** Edição dos dados do cliente (abas Geral e Sistema); tipo de pessoa e documento travados. */
export function ClientEditDialog(props: ClientEditDialogProps) {
    return <ClientFormDialog {...props} />
}
