"use client"

import { useCallback, useEffect, type ReactNode } from "react"
import { useRouter } from "next/navigation"
import { useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { useViewAs, ViewAsProvider, type ViewAsChangeKind, type ViewAsState } from "@nandobfer/perfix/react"
import api, { VIEW_AS_REJECTED_EVENT } from "@/lib/api"
import { reauthorizeChannels } from "@/lib/pusher/client"
import type { ApiResponse } from "@/lib/types/api"
import type { CurrentUser } from "@/features/users/types"
import { canAnyFromUser, companySlugFromPath, viewAsDestination } from "../utils/view-as-navigation"

/**
 * Raiz do "Visualizar como" no navegador: estado por aba (`ViewAsProvider` da
 * `@nandobfer/perfix`) + o que acontece ao iniciar, trocar ou sair:
 *  1. limpa o cache do TanStack Query (nada do contexto anterior sobrevive);
 *  2. reassina os canais do Pusher com a nova autorização;
 *  3. registra a auditoria (início/troca/fim);
 *  4. navega para a primeira tela permitida da empresa atual (se o novo contexto a acessa) ou
 *     para `/`; sendo a tela atual, só recarrega (#225).
 */
export function ViewAsRoot({ children }: { children: ReactNode }) {
    const router = useRouter()
    const queryClient = useQueryClient()

    const handleChange = useCallback(
        async ({ kind, previous, next }: { kind: ViewAsChangeKind; previous: ViewAsState | null; next: ViewAsState | null }) => {
            const slug = companySlugFromPath(window.location.pathname)
            const viewAs = (next ?? previous)?.viewAs
            queryClient.clear()
            reauthorizeChannels()
            if (viewAs) void api.post("/view-as/events", { evento: kind, viewAs, slug }).catch(() => undefined)

            let me: CurrentUser | null = null
            if (slug) {
                try {
                    const { data } = await api.get<ApiResponse<CurrentUser>>("/users/me")
                    me = data.data ?? null
                } catch {
                    me = null
                }
            }
            const destination = viewAsDestination(slug, me?.empresas ?? null, canAnyFromUser(me))
            if (destination !== window.location.pathname) router.push(destination)
            router.refresh()
        },
        [queryClient, router],
    )

    return (
        <ViewAsProvider onChange={(change) => void handleChange(change)}>
            <ViewAsRejectionListener />
            {children}
        </ViewAsProvider>
    )
}

/** O servidor recusou a simulação (não é mais administrador, alvo/perfil/filial inválido): encerra e avisa. */
function ViewAsRejectionListener() {
    const { isSimulating, stop } = useViewAs()

    useEffect(() => {
        if (!isSimulating) return
        const onRejected = (event: Event) => {
            const message = (event as CustomEvent<{ message?: string }>).detail?.message
            toast.error(message || "A simulação foi encerrada.", { id: "view-as-rejected" })
            stop()
        }
        window.addEventListener(VIEW_AS_REJECTED_EVENT, onRejected)
        return () => window.removeEventListener(VIEW_AS_REJECTED_EVENT, onRejected)
    }, [isSimulating, stop])

    return null
}
