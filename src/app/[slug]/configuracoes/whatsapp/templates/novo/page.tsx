import { Suspense } from "react"
import type { Metadata } from "next"
import { Skeleton } from "@/components/ui/skeleton"
import { TemplateFormPage } from "@/features/settings/components/whatsapp/template-form/TemplateFormPage"

export const metadata: Metadata = { title: "Novo template" }

export default function NovoTemplatePage() {
    return (
        <Suspense fallback={<Skeleton className="h-[560px] w-full" />}>
            <TemplateFormPage />
        </Suspense>
    )
}
