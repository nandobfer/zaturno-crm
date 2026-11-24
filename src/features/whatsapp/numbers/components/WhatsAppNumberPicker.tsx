"use client"

import { useEffect } from "react"
import { Smartphone } from "lucide-react"
import { OptionTabs } from "@/components/crm/option-tabs"
import { Select } from "@/components/zaturno/select"
import { Skeleton } from "@/components/ui/skeleton"
import { WhatsAppNotConfiguredNotice } from "../../components/WhatsAppNotConfiguredNotice"
import type { WhatsAppNumberOptionDto } from "../types"

/** Até este total os números aparecem como abas (`OptionTabs`); acima, numa lista (`Select`). */
export const NUMBER_TABS_MAX = 4

const optionLabel = (number: WhatsAppNumberOptionDto) => (number.displayPhoneNumber && number.displayPhoneNumber !== number.titulo ? `${number.titulo} · ${number.displayPhoneNumber}` : number.titulo)

interface WhatsAppNumberPickerProps {
    /** Números ativos da empresa (`useWhatsAppNumberOptions`). */
    numbers: readonly WhatsAppNumberOptionDto[] | undefined
    isLoading?: boolean
    value: string | null
    onChange: (numberId: string) => void
    label?: string
    disabled?: boolean
    error?: string
    /** Escolhe sozinho o primeiro ativo quando nada está escolhido (com um só número, sempre). */
    autoSelectFirst?: boolean
    className?: string
}

/**
 * Escolha do número de WhatsApp de envio (ZC-37): Nova conversa, etapa WhatsApp da campanha e as configurações dos
 * envios sem conversa. Até 4 números em abas; acima disso, lista. Um número só: vem escolhido e aparece como texto.
 * Sem nenhum ativo: o aviso de WhatsApp não configurado.
 */
export function WhatsAppNumberPicker({ numbers, isLoading, value, onChange, label = "Enviar pelo número", disabled, error, autoSelectFirst = false, className }: WhatsAppNumberPickerProps) {
    const list = numbers ?? []
    const first = list[0]?.id ?? null
    const known = value !== null && list.some((number) => number.id === value)
    const shouldPick = !disabled && !isLoading && value === null && (autoSelectFirst || list.length === 1)
    const unavailable = value !== null && !known

    useEffect(() => {
        if (shouldPick && first) onChange(first)
    }, [shouldPick, first, onChange])

    if (isLoading) return <Skeleton className="h-9 w-full" aria-busy="true" />
    if (!list.length && !unavailable) return <WhatsAppNotConfiguredNotice compact className={className} />
    if (disabled || !list.length || (list.length === 1 && !unavailable)) {
        const only = list[0]!
        const selected = list.find((number) => number.id === value) ?? (shouldPick ? only : null)
        return (
            <div className={className}>
                <p className="text-xs font-semibold text-muted-foreground">{label}</p>
                <p className="flex items-center gap-1.5 text-sm font-medium">
                    <Smartphone className="h-3.5 w-3.5 text-primary" aria-hidden /> {selected ? optionLabel(selected) : unavailable ? `Número ${value} indisponível` : "Nenhum número selecionado"}
                </p>
            </div>
        )
    }
    if (list.length <= NUMBER_TABS_MAX) {
        return (
            <div className={className}>
                <p className="mb-1 text-xs font-semibold text-muted-foreground">{label}</p>
                {unavailable && <p className="text-xs text-muted-foreground">Número {value} indisponível</p>}
                <OptionTabs<string>
                    options={list.map((number) => ({ value: number.id, label: number.titulo, title: optionLabel(number) }))}
                    value={value ?? ""}
                    onChange={onChange}
                    aria-label={label}
                    disabled={disabled}
                    className="w-full"
                />
                {error && <p className="mt-1 text-xs text-destructive">{error}</p>}
            </div>
        )
    }
    return (
        <Select
            label={label}
            options={list.map((number) => ({ value: number.id, label: optionLabel(number) }))}
            value={known ? value ?? undefined : undefined}
            onValueChange={onChange}
            disabled={disabled}
            error={error}
            placeholder={unavailable ? `Número ${value} indisponível` : "Escolha o número"}
            className={className}
        />
    )
}
