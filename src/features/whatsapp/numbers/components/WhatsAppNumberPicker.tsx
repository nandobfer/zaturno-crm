"use client"

import { useEffect } from "react"
import { BadgeCheck, Smartphone } from "lucide-react"
import { WHATSAPP_CHANNEL_LABELS } from "../channel"
import { OptionTabs } from "@/components/crm/option-tabs"
import { Select } from "@/components/zaturno/select"
import { Skeleton } from "@/components/ui/skeleton"
import { WhatsAppNotConfiguredNotice } from "../../components/WhatsAppNotConfiguredNotice"
import type { WhatsAppNumberOptionDto } from "../types"

/** Até este total os números aparecem como abas (`OptionTabs`); acima, numa lista (`Select`). */
export const NUMBER_TABS_MAX = 4

/** O que o seletor precisa de cada número (os números da Meta da tela de Configurações também servem). */
export type PickerNumber = Pick<WhatsAppNumberOptionDto, "id" | "titulo" | "displayPhoneNumber"> & Partial<Pick<WhatsAppNumberOptionDto, "canal" | "conexao" | "selecionavel">>

const selectable = (number: PickerNumber) => number.selecionavel !== false

/** ZC-47: a origem (Meta API ou WhatsApp Web) e, na instância desconectada, o selo "Desconectada". */
export function pickerSuffix(number: PickerNumber): string {
    if (!number.canal) return ""
    const origem = WHATSAPP_CHANNEL_LABELS[number.canal]
    return number.canal === "web" && number.conexao !== "conectada" ? `${origem} · Desconectada` : origem
}

const optionLabel = (number: PickerNumber) => {
    const base = number.displayPhoneNumber && number.displayPhoneNumber !== number.titulo ? `${number.titulo} · ${number.displayPhoneNumber}` : number.titulo
    const suffix = pickerSuffix(number)
    return suffix ? `${base} (${suffix})` : base
}

interface WhatsAppNumberPickerProps {
    /** Números ativos da empresa (`useWhatsAppNumberOptions`); instância desconectada aparece sem poder ser escolhida. */
    numbers: readonly PickerNumber[] | undefined
    isLoading?: boolean
    value: string | null
    onChange: (numberId: string) => void
    label?: string
    disabled?: boolean
    error?: string
    /** Escolhe sozinho o primeiro ativo quando nada está escolhido (com um só número, sempre). */
    autoSelectFirst?: boolean
    className?: string
    /** Aviso da lista vazia (padrão: WhatsApp não configurado; campanhas: "precisa de um número da Meta API"). */
    emptyVariant?: "default" | "campaign"
}

/**
 * Escolha do número de WhatsApp de envio (ZC-37): Nova conversa, etapa WhatsApp da campanha e as configurações dos
 * envios sem conversa. Até 4 números em abas; acima disso, lista. Um número só: vem escolhido e aparece como texto.
 * Sem nenhum ativo: o aviso de WhatsApp não configurado.
 */
export function WhatsAppNumberPicker({ numbers, isLoading, value, onChange, label = "Enviar pelo número", disabled, error, autoSelectFirst = false, className, emptyVariant = "default" }: WhatsAppNumberPickerProps) {
    const list = numbers ?? []
    const first = list.find(selectable)?.id ?? null
    const known = value !== null && list.some((number) => number.id === value)
    const shouldPick = !disabled && !isLoading && value === null && (autoSelectFirst || list.length === 1)
    const unavailable = value !== null && !known

    useEffect(() => {
        if (shouldPick && first) onChange(first)
    }, [shouldPick, first, onChange])

    if (isLoading) return <Skeleton className="h-9 w-full" aria-busy="true" />
    if (!list.length && !unavailable) return <WhatsAppNotConfiguredNotice compact className={className} variant={emptyVariant} />
    if (disabled || !list.length || (list.length === 1 && !unavailable)) {
        const only = list[0]!
        const selected = list.find((number) => number.id === value) ?? (shouldPick && selectable(only) ? only : null)
        const Icon = selected?.canal === "meta" ? BadgeCheck : Smartphone
        return (
            <div className={className}>
                <p className="text-xs font-semibold text-muted-foreground">{label}</p>
                <p className="flex items-center gap-1.5 text-sm font-medium">
                    <Icon className="h-3.5 w-3.5 text-primary" aria-hidden />{" "}
                    {selected ? optionLabel(selected) : unavailable ? `Número ${value} indisponível` : only && !selectable(only) ? `${optionLabel(only)}: não pode ser escolhido agora` : "Nenhum número selecionado"}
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
                    options={list.map((number) => ({ value: number.id, label: number.canal ? `${number.titulo} · ${number.canal === "web" ? "Web" : "Meta"}` : number.titulo, title: optionLabel(number), disabled: !selectable(number) }))}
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
            options={list.map((number) => ({ value: number.id, label: optionLabel(number), disabled: !selectable(number) }))}
            value={known ? value ?? undefined : undefined}
            onValueChange={onChange}
            disabled={disabled}
            error={error}
            placeholder={unavailable ? `Número ${value} indisponível` : "Escolha o número"}
            className={className}
        />
    )
}
