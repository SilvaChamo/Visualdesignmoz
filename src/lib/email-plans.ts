export type EmailBillingCycle = 'monthly' | 'semiannual' | 'annual';

export interface EmailPlanDef {
  id: 'email-basico' | 'email-premium' | 'email-enterprise';
  /** Nome do plano no cartão (Básico/Premium/Enterprise). */
  label: string;
  /** Caixas de email incluídas — null = ilimitadas. */
  accounts: number | null;
  storageGb: number;
  /** Preço anual em MT; mensal e semestral são a divisão deste valor. */
  annualPrice: number;
  /** Pacote no Hestia (Contabo) com os mesmos limites. */
  hestiaPackage: string;
  popular: boolean;
}

/**
 * Fonte única dos planos de email (pedido do utilizador, 8 out 2026). Usada
 * por /precos/email, pelo carrinho, pela validação de preço no servidor
 * (package-catalog) e pela criação da conta no servidor (email-plan-provision).
 */
export const EMAIL_PLANS: EmailPlanDef[] = [
  // contas de e-mail: Básico 10, Premium 50, Enterprise ilimitadas (Silva, 17/10/2026)
  // storageGb segue sempre 500 MB por caixa (igual ao Premium: 25/50) — Básico com 10 GB
  // para 10 contas era inconsistente com esse padrão (Silva, 19/10/2026).
  { id: 'email-basico', label: 'Básico', accounts: 10, storageGb: 5, annualPrice: 3080, hestiaPackage: 'VD-Email-Basico', popular: false },
  { id: 'email-premium', label: 'Premium', accounts: 50, storageGb: 25, annualPrice: 4200, hestiaPackage: 'VD-Email-Premium', popular: true },
  { id: 'email-enterprise', label: 'Enterprise', accounts: null, storageGb: 50, annualPrice: 6528, hestiaPackage: 'VD-Email-Enterprise', popular: false },
];

export const EMAIL_CYCLE_MONTHS: Record<EmailBillingCycle, number> = { monthly: 1, semiannual: 6, annual: 12 };
export const EMAIL_CYCLE_LABELS: Record<EmailBillingCycle, string> = { monthly: 'Mensal', semiannual: 'Semestral', annual: 'Anual' };

export function getEmailPlan(id: string): EmailPlanDef | undefined {
  return EMAIL_PLANS.find((p) => p.id === id);
}

/** Nome do produto (carrinho, facturas, hosting_renewals.package_name). */
export function emailPlanProductName(plan: EmailPlanDef): string {
  return `Email ${plan.label}`;
}

/** Preço do ciclo: o anual dividido pelos meses do ciclo, em MT com cêntimos. */
export function getEmailCyclePrice(plan: EmailPlanDef, cycle: EmailBillingCycle): number {
  return Math.round(((plan.annualPrice * EMAIL_CYCLE_MONTHS[cycle]) / 12) * 100) / 100;
}

export function emailCycleForMonths(months: number): EmailBillingCycle | undefined {
  return (Object.keys(EMAIL_CYCLE_MONTHS) as EmailBillingCycle[]).find((c) => EMAIL_CYCLE_MONTHS[c] === months);
}

/** Plano a partir do nome gravado em hosting_renewals.package_name. Inclui o
 * nome antigo "Email Básico" (era o único plano). */
export function emailPlanByProductName(name: string | null | undefined): EmailPlanDef | undefined {
  const clean = String(name || '').trim().toLowerCase();
  return EMAIL_PLANS.find((p) => emailPlanProductName(p).toLowerCase() === clean);
}

/** true para qualquer plano de email (nome do pacote no espelho/renovações). */
export function isEmailPlanPackage(name: string | null | undefined): boolean {
  return Boolean(emailPlanByProductName(name));
}

/** Plano de e-mail de uma conta, a partir do pacote do servidor (VD-Email-…) ou do nome do produto (Email …). */
export function emailPlanOfPackages(...names: Array<string | null | undefined>): EmailPlanDef | undefined {
  for (const name of names) {
    const clean = String(name || '').trim().toLowerCase();
    const plan = EMAIL_PLANS.find((p) => p.hestiaPackage.toLowerCase() === clean) || emailPlanByProductName(name);
    if (plan) return plan;
  }
  return undefined;
}

/** Pacotes sem Mailmarketing: os de só e-mail e o básico (pedido do Silva, 10/10). Vale no menu do painel e no envio. */
export const semMailmarketing = (nome: string) => /email|e-mail|b[aá]sico|basic/i.test(nome);
