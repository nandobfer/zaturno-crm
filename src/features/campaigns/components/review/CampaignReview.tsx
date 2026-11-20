"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, CornerUpLeft, ShieldCheck } from "lucide-react";
import { motion } from "framer-motion";
import { fadeUp } from "@/components/motion/presets";
import { Button } from "@/components/zaturno/button";
import { FormFooter } from "@/components/crm/form-footer";
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug";
import { usePermissions } from "@/features/users/hooks/usePermissions";
import type { CampaignDetailDto } from "../../types";
import { useCampaignAction } from "../../hooks/useCampaignActions";
import { campaignSubtitle } from "../../utils/campaign-subtitle";
import { CampaignPageHeader } from "../CampaignPageHeader";
import { CampaignHistory } from "../detail/CampaignHistory";
import { CampaignSummary } from "../wizard/CampaignSummary";
import { ReturnCampaignDialog } from "./ReturnCampaignDialog";
import { SelfApprovalDialog } from "./SelfApprovalDialog";

/**
 * Revisão de aprovação (FR-048/FR-049): aprovar, devolver com observação ou retirar (só quem
 * submeteu). Quem criou ou submeteu também aprova (autoaprovação): confirma no modal e informa a
 * justificativa obrigatória. Aprovar congela o público.
 */
export function CampaignReview({ campaign }: { campaign: CampaignDetailDto }) {
  const slug = useCompanySlug();
  const router = useRouter();
  const { can, userId } = usePermissions();
  const action = useCampaignAction();
  const [returning, setReturning] = useState(false);
  const [selfApproving, setSelfApproving] = useState(false);
  const isSubmitter = Boolean(userId) && campaign.submetidaPor === userId;
  const isCreator = Boolean(userId) && campaign.criadaPor?.id === userId;
  const selfApproval = isSubmitter || isCreator;
  const run = (kind: "approve" | "withdraw" | "return", text?: string) =>
    action.mutate(
      {
        id: campaign.id,
        action: kind,
        ...(kind === "return" ? { observacao: text } : {}),
        ...(kind === "approve" && text ? { justificativa: text } : {}),
        ...(kind === "approve" ? { versao: campaign.versao } : {}),
      },
      {
        onSuccess: () => {
          setSelfApproving(false);
          setReturning(false);
          if (kind === "approve") router.push(`/${slug}/campanhas`);
        },
      },
    );

  return (
    <div className="flex flex-col gap-6">
      <CampaignPageHeader
        title={`${campaign.codigo} · ${campaign.nome}`}
        description={campaignSubtitle(campaign)}
        status={campaign.status}
        actions={
          isSubmitter &&
          campaign.modoEdicao === "completo" &&
          can("campaigns.edit") && (
            <Button asChild iconBefore="pencil">
              <Link href={`/${slug}/campanhas/${campaign.id}?editar=1`}>
                Editar
              </Link>
            </Button>
          )
        }
      />
      <motion.section
        variants={fadeUp}
        initial="hidden"
        animate="visible"
        className="rounded-md border bg-card shadow-sm"
      >
        <header className="flex items-start gap-3 border-b px-6 py-4">
          <span
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary"
            aria-hidden
          >
            <ShieldCheck className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-base font-semibold leading-tight">
              Revisão da aprovação
            </h2>
            <p className="mt-0.5 text-sm text-muted-foreground">
              Aprovar congela o público e agenda a campanha.
            </p>
          </div>
        </header>
        <div className="space-y-6 p-6">
          <CampaignSummary
            values={campaign.input}
            audience={campaign.publicoEstimado}
          />
          <CampaignHistory items={campaign.historico} className="border-t pt-6" />
        </div>
      </motion.section>
      {(can("campaigns.approve") ||
        (isSubmitter && can("campaigns.submit"))) && (
        <FormFooter>
          {selfApproval && can("campaigns.approve") && (
            <p className="text-sm text-muted-foreground">
              Você criou esta campanha: aprovar pede uma justificativa.
            </p>
          )}
          {isSubmitter && can("campaigns.submit") && (
            <Button
              iconBefore="undo-2"
              disabled={action.isPending}
              onClick={() => run("withdraw")}
            >
              Retirar da aprovação
            </Button>
          )}
          {can("campaigns.approve") && (
            <>
              <Button
                iconBefore={CornerUpLeft}
                disabled={action.isPending}
                onClick={() => setReturning(true)}
              >
                Devolver
              </Button>
              <Button
                appearance="primary"
                iconBefore={CheckCircle2}
                disabled={action.isPending}
                onClick={() =>
                  selfApproval ? setSelfApproving(true) : run("approve")
                }
              >
                Aprovar e agendar
              </Button>
            </>
          )}
        </FormFooter>
      )}
      <ReturnCampaignDialog
        open={returning}
        onOpenChange={setReturning}
        pending={action.isPending}
        onConfirm={(observacao) => run("return", observacao)}
      />
      <SelfApprovalDialog
        open={selfApproving}
        onOpenChange={setSelfApproving}
        pending={action.isPending}
        onConfirm={(justificativa) => run("approve", justificativa)}
      />
    </div>
  );
}
