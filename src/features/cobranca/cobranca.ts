/**
 * Cobrança da mensalidade do sistema (padrão de cobrança da Otimiza Aí).
 *
 * O Gestor da Otimiza Aí é quem sabe se a mensalidade está em dia; aqui só
 * perguntamos e mostramos. Sem as variáveis abaixo preenchidas, nada disto roda:
 * o sistema se comporta exatamente como antes. O aviso nunca bloqueia nada.
 */

export type EstadoAviso = 'em_dia' | 'vence_em_breve' | 'vence_hoje' | 'atrasada';

export interface AvisoCobrancaDados {
  estado: EstadoAviso;
  diasAtraso: number;
  vencimento: string; // AAAA-MM-DD
  valorCentavos: number;
  codigo: string;
  checkoutUrl: string;
}

const GESTOR_URL = (import.meta.env.VITE_GESTOR_URL as string | undefined)?.replace(/\/$/, '');
// Esta chave só consulta o aviso desta padaria (estado, valor, link). Não dá acesso a mais nada.
const CHAVE = import.meta.env.VITE_COBRANCA_CHAVE as string | undefined;
const REF = import.meta.env.VITE_COBRANCA_REF as string | undefined;
const CHECKOUT_BASE = ((import.meta.env.VITE_CHECKOUT_URL as string | undefined) ?? 'https://otimizai.net.br/pay').replace(/\/$/, '');

export const cobrancaConfigurada = Boolean(GESTOR_URL && CHAVE);

export function urlDoCheckout(codigo: string) {
  return `${CHECKOUT_BASE}/${codigo}?embed=1`;
}

/** Origem do checkout, para só aceitar mensagens dele. */
export const origemDoCheckout = (() => {
  try {
    return new URL(CHECKOUT_BASE).origin;
  } catch {
    return '';
  }
})();

/** Devolve o aviso de cobrança, ou null se não há nada a mostrar. Qualquer falha vira null: cobrança nunca derruba o sistema. */
export async function buscarAviso(): Promise<AvisoCobrancaDados | null> {
  if (!cobrancaConfigurada) return null;
  try {
    const url = new URL(`${GESTOR_URL}/api/publico/assinatura`);
    if (REF) url.searchParams.set('ref', REF);
    const res = await fetch(url, { headers: { 'x-sistema-chave': CHAVE! }, signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    const dados = (await res.json()) as { aviso: AvisoCobrancaDados | null };
    return dados.aviso ?? null;
  } catch {
    return null;
  }
}

/** Código do link público `/pay/<codigo>` (10 caracteres, sem 0/o/1/l/i). */
export function codigoDoCaminho(caminho: string): string | null {
  const m = /^\/pay\/([a-z2-9]{10})\/?$/.exec(caminho);
  return m ? m[1] : null;
}
