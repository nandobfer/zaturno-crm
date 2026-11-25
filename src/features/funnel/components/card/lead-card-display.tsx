"use client"

import { createContext, useContext, useMemo, type ReactNode } from "react"
import type { FunnelCardFieldDto } from "../../types"
import { useNow } from "../../hooks/useNow"

/**
 * O que todos os cards do quadro compartilham: as definições dos campos personalizados com o uso
 * "Card do funil" (rótulo, tipo e ordem, vindos com o quadro em `FunnelDto.camposCard`; os valores vêm
 * em `card.camposFunil`) e um relógio único de 1 minuto para "há 2 h" e para a janela de 24 h fechar
 * sozinha.
 */
export interface LeadCardDisplay {
    fields: readonly FunnelCardFieldDto[]
    /** `null` = hora do render (card fora do quadro). */
    now: Date | null
}

const LeadCardDisplayContext = createContext<LeadCardDisplay>({ fields: [], now: null })

export const useLeadCardDisplay = () => useContext(LeadCardDisplayContext)

export function LeadCardDisplayProvider({ fields, now: fixedNow, children }: { fields: readonly FunnelCardFieldDto[]; now?: Date; children: ReactNode }) {
    const clock = useNow(60_000)
    const now = fixedNow ?? clock
    const value = useMemo(() => ({ fields, now }), [fields, now])
    return <LeadCardDisplayContext.Provider value={value}>{children}</LeadCardDisplayContext.Provider>
}
