/**
 * Whitelabel: a marca de uma empresa a partir de uma cor só.
 *
 * A cor cadastrada vira os mesmos 5 valores de marca de uma paleta (src/brands.css), cada um com par
 * claro/escuro. O tom (matiz) da empresa é mantido; a luminosidade é ajustada só o necessário para o
 * contraste AA (4,5:1) com o texto que fica sobre a marca (color.text.inverse) e com a superfície.
 * Neutros, feedback e o resto do sistema não mudam.
 *
 * Os utilitários de cor (OKLCH e contraste da WCAG 2.x) vêm do módulo `/tema` da `@nandobfer/integracoes` (ZC-79);
 * aqui fica só o que é do whitelabel por empresa. Roda no servidor e no navegador.
 */

import { brandValueNames, hexToOklch, MIN_CONTRAST, normalizeHex, oklchToHex, reachContrast, type BrandValues, type Oklch } from "@nandobfer/integracoes/tema";

export {
  brandFromPair,
  brandValueNames,
  contrastRatio,
  hexToOklch,
  normalizeHex,
  oklchToHex,
  reachContrast,
  relativeLuminance,
  type BrandValueName,
  type BrandValues,
  type Oklch,
} from "@nandobfer/integracoes/tema";

export type WhitelabelBrand = {
  /** A cor como foi cadastrada, normalizada (#RRGGBB). */
  input: string;
  light: BrandValues;
  dark: BrandValues;
  /** A cor de destaque no tema claro ficou diferente da cadastrada, para atingir o contraste. */
  isAdjusted: boolean;
};

/** Contraste mínimo do texto sobre a marca e da marca como texto (WCAG AA, texto normal). */
export const minContrast = MIN_CONTRAST;

// Texto sobre a marca (color.text.inverse) e superfícies, nos dois temas (color.css).
const onBrand = { light: "#FFFFFF", dark: "#111714" };
const surface = { light: "#FFFFFF", dark: "#111714" };

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

const shift = (color: Oklch, dl: number): Oklch => ({ ...color, l: clamp(color.l + dl, 0, 1) });

/**
 * Os 5 valores de marca (claro e escuro) a partir da cor da empresa. Cor inválida: null (use a paleta padrão).
 *
 * - Claro: bold é a cor da empresa, escurecida se preciso para o texto branco e para servir de texto na
 *   superfície; hovered e pressed escurecem mais um passo.
 * - Escuro: bold clareia a partir da mesma matiz até o contraste com o texto escuro; hovered e pressed
 *   clareiam mais um passo (como nas paletas do sistema).
 * - subtlest: fundo suave quase neutro, com um toque da matiz.
 */
export function brandFromColor(value: string): WhitelabelBrand | null {
  const input = normalizeHex(value);
  if (!input) return null;
  const base = hexToOklch(input);

  const boldLight = reachContrast(base, [onBrand.light, surface.light], -1);
  const boldDark = reachContrast({ l: clamp(base.l, 0.72, 0.82), c: Math.min(base.c, 0.13), h: base.h }, [onBrand.dark, surface.dark], 1);
  const { light, dark } = brandValues(boldLight, boldDark);

  return { input, light, dark, isAdjusted: light.bold !== input };
}

/**
 * Abaixo desta luminosidade, escurecer mais não se vê: hovered e pressed do tema claro clareiam, partindo
 * de pelo menos minLighten (perto do preto, passos pequenos também não se veem).
 */
const darkestToDarken = 0.32;
const minLighten = 0.24;

/**
 * Os 5 valores a partir dos destaques já calculados (em OKLCH). Fica aqui porque a lib só expõe o `brandFromPair`,
 * que recebe os destaques em hex e os passa de novo pelo contraste: com o hex arredondado, hovered, pressed e
 * subtlest de muitas cores da empresa mudariam (ZC-79).
 */

function brandValues(boldLight: Oklch, boldDark: Oklch): Pick<WhitelabelBrand, "light" | "dark"> {
  const lighten = boldLight.l < darkestToDarken;
  const from = lighten ? { ...boldLight, l: Math.max(boldLight.l, minLighten) } : boldLight;
  const step = lighten ? 0.06 : -0.06;
  const light: BrandValues = {
    bold: oklchToHex(boldLight),
    "bold-hovered": oklchToHex(shift(from, step)),
    "bold-pressed": oklchToHex(shift(from, 2 * step)),
    subtlest: oklchToHex({ l: 0.955, c: Math.min(boldLight.c, 0.018), h: boldLight.h }),
    text: oklchToHex(boldLight),
  };
  const dark: BrandValues = {
    bold: oklchToHex(boldDark),
    "bold-hovered": oklchToHex(shift(boldDark, 0.06)),
    "bold-pressed": oklchToHex(shift(boldDark, 0.12)),
    subtlest: oklchToHex({ l: 0.28, c: Math.min(boldDark.c, 0.04), h: boldDark.h }),
    text: oklchToHex(boldDark),
  };
  return { light, dark };
}

/**
 * As 10 variáveis da camada de marca (src/brands.css) para a cor da empresa, prontas para o style de um
 * elemento com data-brand ou para o <html>. Cor inválida: objeto vazio (fica a paleta do elemento).
 */
export function brandStyle(value: string): Record<string, string> {
  const brand = brandFromColor(value);
  if (!brand) return {};
  const vars: Record<string, string> = {};
  for (const name of brandValueNames) {
    vars[`--sp-brand-${name}-light`] = brand.light[name];
    vars[`--sp-brand-${name}-dark`] = brand.dark[name];
  }
  return vars;
}

/** Seletores aceitos: :root, um atributo data-* (com valor simples) ou os dois juntos, como :root[data-whitelabel]. */
const selectorPattern = /^(:root)?(\[data-[a-z-]+(="[a-z0-9-]+")?\])?$/;

/**
 * As mesmas variáveis como regra CSS, para camadas que abrem no <body> (modais, menus, dicas) e para o
 * HTML do servidor já sair com a marca. Só contém nomes e hex calculados: nada digitado vai para o CSS.
 */
export function brandCss(value: string, selector = ":root"): string {
  const vars = brandStyle(value);
  const body = Object.entries(vars)
    .filter(([name, hex]) => /^--sp-brand-[a-z-]+-(light|dark)$/.test(name) && /^#[0-9A-F]{6}$/.test(hex))
    .map(([name, hex]) => `${name}: ${hex};`)
    .join(" ");
  return body ? `${selector && selectorPattern.test(selector) ? selector : ":root"} { ${body} }` : "";
}
