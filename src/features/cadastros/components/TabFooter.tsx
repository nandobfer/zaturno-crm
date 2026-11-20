import type { ReactNode } from "react"
import { Button } from "@/components/zaturno/button"

interface TabFooterProps {
    isSubmitting: boolean
    onCancel: () => void
    submitLabel: string
    showSpinner?: boolean
}

export const TabFooter = ({
    isSubmitting,
    onCancel,
    submitLabel,
    showSpinner,
}: TabFooterProps) => {
    return (
        <div className="flex justify-end gap-2 border-t border-default pt-6 mt-auto">
            <Button onClick={onCancel} disabled={isSubmitting}>
                Cancelar
            </Button>
            <Button type="submit" appearance="primary" disabled={isSubmitting} isLoading={showSpinner && isSubmitting}>
                {submitLabel}
            </Button>
        </div>
    )
}

interface TabWrapperProps extends TabFooterProps {
    children: ReactNode
    className?: string
}

export const TabWrapper = ({ children, className, ...footerProps }: TabWrapperProps) => {
    return (
        <div className={`flex flex-col gap-6 ${className ?? ""}`}>
            {children}
            <TabFooter {...footerProps} />
        </div>
    )
}
