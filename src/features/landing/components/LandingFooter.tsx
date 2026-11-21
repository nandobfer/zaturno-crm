import Link from "next/link"
import { ZaturnoLogoLink } from "@/components/brand/ZaturnoLogoLink"
import { cn } from "@/lib/utils"
import { PRIVACY_PATH, TERMS_PATH } from "@/features/legal/constants"
import { LANDING_CTA, LANDING_FOOTER } from "../content"
import { LANDING_CONTAINER } from "./landing-layout"

const link = "text-body text-subtle transition-colors hover:text-default"

/** Rodapé: marca, frase, "Zaturno · {ano}" (o mesmo do rodapé do app, ZC-10), termos de uso, política de privacidade e "Entrar" para quem não entrou. */
export function LandingFooter({ signedIn }: { signedIn: boolean }) {
    return (
        <footer className="border-t border-default py-600" data-testid="landing-footer">
            <div className={cn(LANDING_CONTAINER, "flex flex-col gap-400 md:flex-row md:items-center md:justify-between")}>
                <div className="flex flex-col gap-100">
                    <ZaturnoLogoLink variant="crm" tone="negative" height={24} linkClassName="self-start" />
                    <p className="text-body text-subtle">{LANDING_FOOTER.tagline}</p>
                    {/* O ano do servidor e o do navegador só divergem na virada do ano: sem aviso de hidratação. */}
                    <p suppressHydrationWarning className="text-body-small text-subtlest">
                        Zaturno · {new Date().getFullYear()}
                    </p>
                </div>
                <nav aria-label="Rodapé" className="flex flex-wrap gap-x-400 gap-y-100">
                    <Link href={TERMS_PATH} className={link}>
                        {LANDING_FOOTER.terms}
                    </Link>
                    <Link href={PRIVACY_PATH} className={link}>
                        {LANDING_FOOTER.privacy}
                    </Link>
                    {!signedIn && (
                        <Link href="/sign-in" className={link}>
                            {LANDING_CTA.signIn}
                        </Link>
                    )}
                </nav>
            </div>
        </footer>
    )
}
