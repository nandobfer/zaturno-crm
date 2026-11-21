"use client"

import type { ReactNode } from "react"
import type { LucideIcon } from "lucide-react"
import { useFormContext } from "react-hook-form"
import { cn } from "@/lib/utils"
import type { TemplateFormData, TemplateFormInput } from "../../../schemas/whatsapp-template.schema"

export const useTemplateForm = () => useFormContext<TemplateFormInput, unknown, TemplateFormData>()

interface FormSectionProps {
    icon: LucideIcon
    title: string
    description?: string
    optional?: boolean
    action?: ReactNode
    children: ReactNode
}

/** Bloco do formulário de template (título, dica e campos). */
export function FormSection({ icon: Icon, title, description, optional, action, children }: FormSectionProps) {
    return (
        <section className="space-y-3 rounded-md border bg-card p-4">
            <div className="flex items-start justify-between gap-2">
                <div>
                    <h2 className="flex items-center gap-2 text-sm font-semibold">
                        <Icon className="h-4 w-4 text-primary" aria-hidden />
                        {title}
                        {optional && <span className="text-[11px] font-normal text-muted-foreground">(opcional)</span>}
                    </h2>
                    {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
                </div>
                {action}
            </div>
            {children}
        </section>
    )
}

/** Contador `n/limite` que fica vermelho ao passar do limite. */
export function CharCount({ value, max }: { value: string; max: number }) {
    const over = value.length > max
    return (
        <span className={cn("text-[11px] tabular-nums", over ? "font-medium text-destructive" : value.length > max * 0.9 ? "text-amber-600" : "text-muted-foreground")}>
            {value.length}/{max}
        </span>
    )
}
