"use client"

import { motion } from "framer-motion"
import { Megaphone } from "lucide-react"
import { cardMotion } from "@nandobfer/integracoes/react"
import { Card } from "@/components/zaturno/card"
import { guideTarget } from "@/features/guides/catalog/targets"
import { CopyBlock } from "@/features/marketing/components/CopyBlock"
import { GOOGLE_ADS_CALLBACK_PATH } from "@/features/marketing/google-ads/constants"

const publicOrigin = () => (process.env.NEXT_PUBLIC_APP_URL ?? "").trim().replace(/\/+$/, "") || (typeof window === "undefined" ? "" : window.location.origin)

/** Aplicativo do Google Cloud usado por todas as empresas no Google Ads (ZC-98): o que cadastrar lá. */
export function GoogleAdsAppCard() {
    return (
        <motion.div {...cardMotion} {...guideTarget("marketing.google-aplicativo")}>
            <Card icon={<Megaphone />} title="Aplicativo do Google Ads" description="Um só para o CRM inteiro. Cada empresa conecta a própria conta em Configurações › Marketing › Google Ads.">
                <div className="space-y-4 text-sm">
                    <ol className="list-decimal space-y-1 pl-5 text-subtle">
                        <li>No projeto do Google Cloud, habilite a Google Ads API e a Data Manager API.</li>
                        <li>Crie um ID do cliente OAuth do tipo Aplicativo da Web com o endereço de retorno abaixo.</li>
                        <li>Publique a tela de consentimento com os escopos adwords e datamanager. Em modo de teste, a autorização vence em 7 dias.</li>
                        <li>Peça ao Google o nível de acesso de produção para o projeto antes de usar contas reais.</li>
                    </ol>
                    <CopyBlock label="Endereço de retorno" value={`${publicOrigin()}${GOOGLE_ADS_CALLBACK_PATH}`} />
                </div>
            </Card>
        </motion.div>
    )
}
