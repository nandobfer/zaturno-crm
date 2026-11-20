"use client"

import Link from "next/link"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { FORM_GRID } from "@/components/crm/form-grid"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import type { SendableTemplateDto } from "@/features/conversations/types"
import { templateFields, type TemplateField, type TemplateValues } from "@/features/conversations/utils/template-fill"

interface ProposalTemplateFieldsProps {
    contactName: string
    templates: SendableTemplateDto[]
    template: SendableTemplateDto | undefined
    values: TemplateValues
    onTemplate: (templateId: string) => void
    onValues: (values: TemplateValues) => void
}

function valueOf(values: TemplateValues, field: TemplateField): string {
    if (field.kind === "body") return values.parametros[String(field.number)] ?? ""
    if (field.kind === "header") return values.parametrosCabecalho?.[String(field.number)] ?? ""
    return values.parametrosBotoes?.find((button) => button.index === field.index)?.value ?? ""
}

function withValue(values: TemplateValues, field: TemplateField, value: string): TemplateValues {
    if (field.kind === "body") return { ...values, parametros: { ...values.parametros, [String(field.number)]: value } }
    if (field.kind === "header") return { ...values, parametrosCabecalho: { ...(values.parametrosCabecalho ?? {}), [String(field.number)]: value } }
    const others = (values.parametrosBotoes ?? []).filter((button) => button.index !== field.index)
    return { ...values, parametrosBotoes: [...others, { index: field.index, subType: field.subType, value }] }
}

/**
 * Janela de 24 h fechada (RN-029): a proposta vai no cabeçalho de um modelo de mensagem aprovado
 * com documento. Sem nenhum, orienta a criar em Configurações › WhatsApp (MSG-011).
 */
export function ProposalTemplateFields({ contactName, templates, template, values, onTemplate, onValues }: ProposalTemplateFieldsProps) {
    const slug = useCompanySlug()
    if (templates.length === 0) {
        return (
            <Alert variant="warning">
                <AlertDescription className="space-y-1 text-xs">
                    <span className="block">
                        A janela de 24 h de {contactName} está fechada. Para enviar, é preciso um modelo de mensagem aprovado com documento no cabeçalho. Crie um em Configurações › WhatsApp.
                    </span>
                    <Link href={`/${slug}/configuracoes/whatsapp/templates/novo`} className="font-medium underline">
                        Ir para Configurações › WhatsApp
                    </Link>
                </AlertDescription>
            </Alert>
        )
    }
    const fields = template ? templateFields(template) : []
    return (
        <div className="space-y-3">
            <p className="text-xs text-muted-foreground">A janela de 24 h de {contactName} está fechada: a proposta vai no cabeçalho de um modelo de mensagem aprovado.</p>
            <div className="space-y-1.5">
                <Label htmlFor="proposta-modelo-mensagem">Modelo de mensagem</Label>
                <Select value={template?.templateId ?? ""} onValueChange={onTemplate}>
                    <SelectTrigger id="proposta-modelo-mensagem" className="w-full">
                        <SelectValue placeholder="Escolha o modelo de mensagem" />
                    </SelectTrigger>
                    <SelectContent>
                        {templates.map((item) => (
                            <SelectItem key={item.templateId} value={item.templateId}>
                                {item.name}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
            </div>
            {fields.length > 0 && (
                <div className={FORM_GRID}>
                    {fields.map((field) => (
                        <div key={field.key} className="space-y-1.5">
                            <Label htmlFor={`proposta-variavel-${field.key}`}>{field.label}</Label>
                            <Input id={`proposta-variavel-${field.key}`} value={valueOf(values, field)} placeholder={field.example} onChange={(event) => onValues(withValue(values, field, event.target.value))} />
                        </div>
                    ))}
                </div>
            )}
        </div>
    )
}
