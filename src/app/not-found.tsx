import Link from "next/link"
import { PageNotFoundScreen } from "@/features/auth/components/PageNotFoundScreen"

/**
 * 404 GENÉRICA. É a mesma página para slug inexistente, empresa inativa e usuário sem acesso à
 * empresa — nunca revela se a empresa existe. Conectada, a pessoa vê o cabeçalho padrão e o Sair;
 * desconectada, "Voltar para o início".
 */
export default function NotFound() {
    return (
        <PageNotFoundScreen
            signedOutChildren={
                <Link href="/" className="font-medium text-primary hover:underline">
                    Voltar para o início
                </Link>
            }
        />
    )
}
