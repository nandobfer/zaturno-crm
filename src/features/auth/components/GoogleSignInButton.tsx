"use client"

import { Button } from "@/components/zaturno/button"
import { GoogleLogo } from "@/components/brand/GoogleLogo"

/** "ou" + "Entrar com Google" (só aparece com a integração Autenticação configurada). */
export function GoogleSignInButton({ onClick, isLoading, disabled }: { onClick: () => void; isLoading: boolean; disabled: boolean }) {
    return (
        <>
            <div className="flex items-center gap-3 text-xs uppercase text-subtlest" aria-hidden="true" data-testid="auth-divider">
                <span className="h-px flex-1 bg-[var(--sp-border)]" />
                ou
                <span className="h-px flex-1 bg-[var(--sp-border)]" />
            </div>
            <Button type="button" fullWidth onClick={onClick} isLoading={isLoading} disabled={disabled} className="h-12 rounded-lg text-body-large">
                <GoogleLogo />
                Entrar com Google
            </Button>
        </>
    )
}
