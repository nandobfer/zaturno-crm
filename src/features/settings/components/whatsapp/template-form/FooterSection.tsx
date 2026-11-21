"use client"

import { AlignEndHorizontal } from "lucide-react"
import { Controller } from "react-hook-form"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { TEMPLATE_LIMITS } from "../../../schemas/whatsapp-template.schema"
import { CharCount, FormSection, useTemplateForm } from "./FormSection"
import { FieldMessage } from "@/components/crm/field"

/** Rodapé opcional: texto curto em cinza, sem variáveis. */
export function FooterSection({ disabled }: { disabled: boolean }) {
    const { control, formState } = useTemplateForm()
    return (
        <FormSection icon={AlignEndHorizontal} title="Rodapé" optional description="Texto curto em cinza abaixo da mensagem.">
            <Controller
                control={control}
                name="footer"
                render={({ field }) => (
                    <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                            <Label htmlFor="template-footer">Texto do rodapé</Label>
                            <CharCount value={field.value ?? ""} max={TEMPLATE_LIMITS.footer} />
                        </div>
                        <Input
                            id="template-footer"
                            {...field}
                            value={field.value ?? ""}
                            disabled={disabled}
                            placeholder="ex.: Responda SAIR para não receber mais mensagens"
                            aria-invalid={Boolean(formState.errors.footer) || undefined}
                        />
                        <FieldMessage message={formState.errors.footer?.message} />
                    </div>
                )}
            />
        </FormSection>
    )
}
