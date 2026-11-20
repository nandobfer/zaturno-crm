"use client"

import { useMemo } from "react"
import type { ScopedPlacement } from "@/features/clients/components/ClientFormDialog"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { useCurrentUser } from "@/features/users/hooks/useCurrentUser"
import { usePermissions } from "@/features/users/hooks/usePermissions"

/** "+ Novo cliente" da Nova conversa: filial e vendedor de quem cadastra (carteira restrita → só ele). */
export function useScopedPlacement(): ScopedPlacement {
    const slug = useCompanySlug()
    const { data: me } = useCurrentUser()
    const { escoposRestritos } = usePermissions()
    return useMemo(() => {
        const filiais = me?.empresas.find((item) => item.slug === slug)?.filiais ?? []
        const userId = me?._id ?? null
        return { filiais, vendedorId: userId, vendedores: escoposRestritos.includes("carteira") && userId ? [userId] : null }
    }, [me, slug, escoposRestritos])
}
