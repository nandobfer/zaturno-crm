"use client"

import { AnimatePresence, motion } from "framer-motion"
import { MessageSquareText } from "lucide-react"
import { Controller, useWatch } from "react-hook-form"
import { FORM_GRID_COMPACT } from "@/components/crm/form-grid"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { TEMPLATE_LIMITS } from "../../../schemas/whatsapp-template.schema"
import { compactVariables, isSequential, maxVariable, variableNumbers, variableTokens } from "../../../utils/template-variables"
import { FormattedTextarea } from "./FormattedTextarea"
import { CharCount, FormSection, useTemplateForm } from "./FormSection"
import { FieldMessage } from "@/components/crm/field"

/**
 * Corpo com a barra de formatação do WhatsApp e variáveis numeradas. "Variável" insere a próxima
 * (`{{n+1}}`); ao sair do campo, a numeração é compactada se alguma foi apagada, levando os
 * exemplos junto. Cada variável ganha um campo de exemplo (exigido pela Meta).
 */
export function BodySection({ disabled }: { disabled: boolean }) {
    const { control, formState, getValues, setValue } = useTemplateForm()
    const body = useWatch({ control, name: "body" }) ?? ""
    const numbers = variableTokens(body).every((token) => /^\d+$/.test(token)) ? variableNumbers(body) : []
    const errors = formState.errors

    const compact = () => {
        const text = getValues("body") ?? ""
        if (isSequential(text) || variableTokens(text).some((token) => !/^\d+$/.test(token))) return
        const result = compactVariables(text, (getValues("bodyExamples") ?? []).map((value) => value ?? ""))
        setValue("body", result.text, { shouldValidate: true, shouldDirty: true })
        setValue("bodyExamples", result.examples, { shouldValidate: true })
    }

    return (
        <FormSection icon={MessageSquareText} title="Mensagem" description="Selecione um trecho e use a barra para formatar, como no WhatsApp.">
            <Controller
                control={control}
                name="body"
                render={({ field }) => (
                    <div className="space-y-1.5" onBlur={compact}>
                        <div className="flex items-center justify-between">
                            <Label htmlFor="template-body">Corpo</Label>
                            <CharCount value={field.value ?? ""} max={TEMPLATE_LIMITS.body} />
                        </div>
                        <FormattedTextarea
                            id="template-body"
                            value={field.value ?? ""}
                            onChange={(value) => setValue("body", value, { shouldValidate: true, shouldDirty: true })}
                            nextVariable={() => `{{${maxVariable(getValues("body") ?? "") + 1}}}`}
                            placeholder="Olá {{1}}, sua cotação *CT-1234* está pronta. Responda para falar com o vendedor."
                            invalid={Boolean(errors.body)}
                            disabled={disabled}
                            describedBy="template-body-hint"
                        />
                        <p id="template-body-hint" className="text-xs text-muted-foreground">
                            *negrito*, _itálico_, ~tachado~, `código`. O texto não pode começar nem terminar com uma variável.
                        </p>
                        <FieldMessage message={errors.body?.message} />
                    </div>
                )}
            />
            <AnimatePresence initial={false}>
                {numbers.length > 0 && (
                    <motion.div
                        key="examples"
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.18 }}
                        className="space-y-2 overflow-hidden"
                    >
                        <p className="text-xs font-semibold uppercase text-muted-foreground">Exemplos das variáveis</p>
                        <div className={FORM_GRID_COMPACT}>
                            {numbers.map((n) => (
                                <div key={n} className="space-y-1">
                                    <Label htmlFor={`template-example-${n}`} className="font-mono text-xs">{`{{${n}}}`}</Label>
                                    <Controller
                                        control={control}
                                        name={`bodyExamples.${n - 1}`}
                                        render={({ field }) => (
                                            <Input
                                                id={`template-example-${n}`}
                                                value={field.value ?? ""}
                                                onChange={field.onChange}
                                                onBlur={field.onBlur}
                                                disabled={disabled}
                                                placeholder={n === 1 ? "ex.: Maria" : "Valor de exemplo"}
                                                aria-invalid={Boolean(errors.bodyExamples?.[n - 1]) || undefined}
                                            />
                                        )}
                                    />
                                    <FieldMessage message={errors.bodyExamples?.[n - 1]?.message} />
                                </div>
                            ))}
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </FormSection>
    )
}
