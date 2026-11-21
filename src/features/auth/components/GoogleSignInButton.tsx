"use client"

import { Button } from "@/components/zaturno/button"
import { GoogleLogo } from "@/components/brand/GoogleLogo"

/** "ou" + "Entrar com Google" (só aparece com a integração Autenticação configurada). */
export function GoogleSignInButton({ onClick, isLoading, disabled }: { onClick: () => void; isLoading: boolean; disabled: boolean }) {
    return (
        <>
            <div className="relative py-1" aria-hidden="true">
                <div className="absolute inset-0 flex items-center">
                    <span className="w-full border-t border-default" />
                </div>
                <div className="relative flex justify-center text-xs uppercase">
                    <span className="bg-card px-2 text-subtlest">ou</span>
                </div>
            </div>
            <Button type="button" fullWidth onClick={onClick} isLoading={isLoading} disabled={disabled}>
                <GoogleLogo />
                Entrar com Google
            </Button>
        </>
    )
}
