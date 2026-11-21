import { Suspense } from "react"
import type { Metadata } from "next"
import { Skeleton } from "@/components/ui/skeleton"
import { TemplateFormPage } from "@/features/settings/components/whatsapp/template-form/TemplateFormPage"

export const metadata: Metadata = { title: "Template" }

export default async function TemplatePage({ params }: { params: Promise<{ templateId: string }> }) {
    const { templateId } = await params
    return (
        <Suspense fallback={<Skeleton className="h-[560px] w-full" />}>
            <TemplateFormPage templateId={decodeURIComponent(templateId)} />
        </Suspense>
    )
}
