import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/**
 * Junta classes e resolve conflitos do Tailwind (clsx + tailwind-merge), configurado com as classes dos tokens:
 * sem isso, text-body (tamanho) e text-default (cor) seriam tratados como o mesmo grupo e uma das duas seria
 * descartada. Adaptação do CRM (ADR 0005): o DS usa o pacote `cn`; aqui é o tailwind-merge que já temos.
 */
const twMerge = extendTailwindMerge<"eyebrow">({
  extend: {
    theme: {
      radius: ["050", "100", "200", "300", "400", "circle"],
      shadow: ["raised", "overlay"],
      text: [
        "heading-xxlarge",
        "heading-xlarge",
        "heading-large",
        "heading-medium",
        "heading-small",
        "heading-xsmall",
        "heading-xxsmall",
        "body-large",
        "body",
        "body-small",
        "code",
        "eyebrow",
      ],
    },
    classGroups: {
      z: [{ z: ["sticky", "navigation", "blanket", "modal", "popover", "toast", "tooltip"] }],
      // Utilitário próprio do DS (tamanho, altura de linha, peso e espaçamento): sem isto, `<Label className="eyebrow">`
      // mantinha o text-heading-xsmall do Label, que vencia no CSS e deixava o rótulo com 16px.
      eyebrow: ["eyebrow"],
    },
    conflictingClassGroups: {
      eyebrow: ["font-size", "leading", "font-weight", "tracking"],
      "font-size": ["eyebrow"],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
