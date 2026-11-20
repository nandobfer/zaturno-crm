"use client"

import { useEffect, useMemo, useRef } from "react"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { useCurrentUser } from "@/features/users/hooks/useCurrentUser"
import { acquireChannel, isPusherClientAvailable, releaseChannel } from "./client"
import { companyAllChannel, companyBranchChannel } from "./channel-names"

/**
 * Assina os canais de LISTA da empresa da rota conforme o escopo do usuário (contracts/realtime.md):
 * sem restrição de filial → `private-company-{id}-all`; com restrição → um canal por filial do
 * vínculo. Os handlers recebem só ids; o cliente reage invalidando/atualizando o cache.
 * Assinatura em `useEffect` com limpeza (`releaseChannel` com contagem de referências).
 */
export function useCompanyChannels(): string[] {
    const slug = useCompanySlug()
    const { data: me } = useCurrentUser()
    return useMemo(() => {
        const company = me?.empresas.find((item) => item.slug === slug)
        if (!company) return []
        if (!me?.escoposRestritos.includes("filial")) return [companyAllChannel(company.id)]
        return company.filiais.map((filialId) => companyBranchChannel(company.id, filialId))
    }, [me, slug])
}

export type RealtimeHandlers = Record<string, (payload: Record<string, unknown>) => void>

export function useCompanyRealtime(handlers: RealtimeHandlers, channelsOverride?: string[]) {
    const scopeChannels = useCompanyChannels()
    const channels = channelsOverride ?? scopeChannels
    const handlersRef = useRef(handlers)
    useEffect(() => {
        handlersRef.current = handlers
    })
    const events = Object.keys(handlers).sort().join("|")
    const channelKey = channels.join("|")

    useEffect(() => {
        if (!isPusherClientAvailable() || !channelKey) return
        const names = channelKey.split("|")
        const eventNames = events ? events.split("|") : []
        const bound = names.map((name) => {
            const channel = acquireChannel(name)
            const listeners = eventNames.map((event) => {
                const listener = (payload: Record<string, unknown>) => handlersRef.current[event]?.(payload ?? {})
                channel.bind(event, listener)
                return [event, listener] as const
            })
            return { name, channel, listeners }
        })
        return () => {
            for (const { name, channel, listeners } of bound) {
                for (const [event, listener] of listeners) channel.unbind(event, listener)
                releaseChannel(name)
            }
        }
    }, [channelKey, events])
}
