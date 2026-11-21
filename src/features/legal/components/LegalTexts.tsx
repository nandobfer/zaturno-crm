"use client"

import { Tabs } from "@/components/zaturno/tabs"
import { Markdown } from "@/components/crm/markdown"
import { cn } from "@/lib/utils"

/** Termos de uso e política de privacidade em abas (somente leitura): aceite, versão do histórico e leitura sem edição. */
export function LegalTexts({ termosDeUso, politicaPrivacidade, scrollable = false }: { termosDeUso: string; politicaPrivacidade: string; scrollable?: boolean }) {
    const panel = (text: string) => (
        <div className={cn("rounded-100 border border-default bg-surface-sunken p-200", scrollable && "max-h-[50vh] overflow-y-auto")}>
            <Markdown>{text}</Markdown>
        </div>
    )
    return (
        <Tabs
            label="Documentos"
            fullWidth
            defaultValue="termos"
            items={[
                { value: "termos", label: "Termos de uso", content: panel(termosDeUso) },
                { value: "privacidade", label: "Política de privacidade", content: panel(politicaPrivacidade) },
            ]}
        />
    )
}
