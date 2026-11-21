"use client"

import { KeyRound } from "lucide-react"
import { Controller } from "react-hook-form"
import { FieldMessage } from "@/components/crm/field"
import { FORM_GRID } from "@/components/crm/form-grid"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/zaturno/switch"
import { TEMPLATE_LIMITS } from "../../../schemas/whatsapp-template.schema"
import { CharCount, FormSection, useTemplateForm } from "./FormSection"

/**
 * Autenticação (código de verificação): corpo, rodapé e botão têm texto fixo da Meta. O CRM só
 * escolhe a recomendação de segurança, a validade do código e o texto do botão de copiar.
 */
export function AuthenticationSection({ disabled }: { disabled: boolean }) {
    const { control, formState } = useTemplateForm()
    const errors = formState.errors
    return (
        <FormSection icon={KeyRound} title="Código de verificação" description="A Meta monta a mensagem com o código; o texto do corpo e do rodapé é fixo.">
            <Controller
                control={control}
                name="authSecurityRecommendation"
                render={({ field }) => (
                    <Switch
                        label="Incluir a recomendação de segurança"
                        helperText="Acrescenta “Para sua segurança, não compartilhe este código.” ao corpo."
                        checked={field.value ?? true}
                        onCheckedChange={field.onChange}
                        disabled={disabled}
                    />
                )}
            />
            <div className={FORM_GRID}>
                <Controller
                    control={control}
                    name="authCodeExpirationMinutes"
                    render={({ field }) => (
                        <div className="space-y-1.5">
                            <Label htmlFor="template-auth-expiration">Validade do código em minutos (opcional)</Label>
                            <Input
                                id="template-auth-expiration"
                                type="number"
                                inputMode="numeric"
                                min={1}
                                max={90}
                                value={field.value ?? ""}
                                onChange={(event) => field.onChange(event.target.value === "" ? null : Number(event.target.value))}
                                onBlur={field.onBlur}
                                disabled={disabled}
                                placeholder="ex.: 10"
                                aria-invalid={Boolean(errors.authCodeExpirationMinutes) || undefined}
                            />
                            <FieldMessage message={errors.authCodeExpirationMinutes?.message} />
                        </div>
                    )}
                />
                <Controller
                    control={control}
                    name="authButtonText"
                    render={({ field }) => (
                        <div className="space-y-1.5">
                            <div className="flex items-center justify-between">
                                <Label htmlFor="template-auth-button">Texto do botão de copiar</Label>
                                <CharCount value={field.value ?? ""} max={TEMPLATE_LIMITS.buttonText} />
                            </div>
                            <Input
                                id="template-auth-button"
                                {...field}
                                value={field.value ?? ""}
                                disabled={disabled}
                                placeholder="ex.: Copiar código"
                                aria-invalid={Boolean(errors.authButtonText) || undefined}
                            />
                            <FieldMessage message={errors.authButtonText?.message} />
                        </div>
                    )}
                />
            </div>
        </FormSection>
    )
}
