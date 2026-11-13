/**
 * Saúde da carteira de clientes — tudo DERIVADO de vendas/perdas/comercios/tarefas
 * (nada aqui é gravado). Cobre: frequência/ritmo de compra, atrasado/inativo, queda de
 * volume, troca de mercadoria, mix de produtos, recuperação de inativos, alertas e
 * tarefas do vendedor.
 *
 * Os limiares abaixo foram combinados com o cliente (respostas às perguntas de
 * 2026-11-13) — mudar o número aqui muda o sistema inteiro.
 */
import type { Comercio, Perda, Produto, Tarefa, TipoAlertaCarteira, Venda } from '@/types';
import { fmtBRLCompact } from './format';
import { toISO } from './periodo';

/** Avisos fixos que o cliente quer MANTER, iguais para todos os clientes. */
export const LIMIAR_ATENCAO_DIAS = 15;
export const LIMIAR_CRITICO_DIAS = 45;
/** Sem comprar há tanto tempo, o cliente é considerado inativo (resposta do cliente: 60 dias). */
export const LIMIAR_INATIVO_DIAS = 60;
/** Queda de volume que dispara o alerta (resposta do cliente: 30% está bom). */
export const LIMIAR_QUEDA_PCT = 30;
/** Para falar em "ritmo" do cliente são necessárias pelo menos 3 datas de compra (2 intervalos). */
export const MIN_COMPRAS_PARA_RITMO = 3;
/** Produto que o cliente não leva há tanto tempo é considerado "parou de comprar". */
export const JANELA_MIX_DIAS = 60;

/* ------------------------------------------------------------------ *
 * Datas (tudo em ISO YYYY-MM-DD, fuso local — mesma convenção de periodo.ts)
 * ------------------------------------------------------------------ */
const dia = (iso: string): number => new Date(iso + 'T00:00:00').getTime();
export const diasEntreISO = (de: string, ate: string): number => Math.round((dia(ate) - dia(de)) / 86_400_000);
export const somarDiasISO = (iso: string, n: number): string => {
  const d = new Date(iso + 'T00:00:00');
  d.setDate(d.getDate() + n);
  return toISO(d);
};
export const hojeISO = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/* ------------------------------------------------------------------ *
 * Situação de cada cliente
 * ------------------------------------------------------------------ */
export type FaixaRecompra = 'sem_compra' | 'em_dia' | 'atencao' | 'critico' | 'inativo';

export interface SituacaoCliente {
  comercio: Comercio;
  /** Datas distintas de compra, da mais antiga para a mais recente. */
  datasCompra: string[];
  ultimaCompra: string | null;
  diasSemComprar: number | null;
  /** Média de dias entre uma compra e a seguinte — null com menos de 3 compras. */
  ritmoDias: number | null;
  /** Faixa FIXA (15/45/60 dias), igual para todo cliente. */
  faixa: FaixaRecompra;
  /** Passou do ritmo próprio do cliente (só existe quando o ritmo é conhecido). */
  atrasado: boolean;
  /** Valor comprado nos últimos 30 dias. */
  volumeAtual: number;
  /** Média mensal (30 dias) dos 3 períodos anteriores. */
  volumeBase: number;
  /** Queda em % (positivo = caiu); null quando não há base de comparação. */
  quedaPct: number | null;
  temQueda: boolean;
}

export const datasDeCompra = (vendas: Venda[], comercioId: string): string[] =>
  [...new Set(vendas.filter((v) => v.comercio_id === comercioId).map((v) => v.data_venda))].sort();

export function calcularRitmo(datas: string[]): number | null {
  if (datas.length < MIN_COMPRAS_PARA_RITMO) return null;
  return diasEntreISO(datas[0], datas[datas.length - 1]) / (datas.length - 1);
}

const somaValor = (vendas: Venda[], de: string, ate: string): number =>
  vendas.filter((v) => v.data_venda >= de && v.data_venda <= ate).reduce((a, v) => a + v.valor_total, 0);

/** Queda de volume: últimos 30 dias contra a média dos 3 períodos de 30 dias anteriores. */
export function calcularQueda(vendasDoCliente: Venda[], hoje: string): { atual: number; base: number; quedaPct: number | null } {
  const atual = somaValor(vendasDoCliente, somarDiasISO(hoje, -29), hoje);
  const base =
    somaValor(vendasDoCliente, somarDiasISO(hoje, -119), somarDiasISO(hoje, -30)) / 3;
  const quedaPct = base > 0 ? ((base - atual) / base) * 100 : null;
  return { atual, base, quedaPct };
}

export function situacaoDoCliente(comercio: Comercio, vendas: Venda[], hoje: string = hojeISO()): SituacaoCliente {
  const doCliente = vendas.filter((v) => v.comercio_id === comercio.id);
  const datasCompra = [...new Set(doCliente.map((v) => v.data_venda))].sort();
  const ultimaCompra = datasCompra.length ? datasCompra[datasCompra.length - 1] : null;
  const diasSemComprar = ultimaCompra ? diasEntreISO(ultimaCompra, hoje) : null;
  const ritmoDias = calcularRitmo(datasCompra);

  let faixa: FaixaRecompra = 'em_dia';
  if (diasSemComprar === null) faixa = 'sem_compra';
  else if (diasSemComprar >= LIMIAR_INATIVO_DIAS) faixa = 'inativo';
  else if (diasSemComprar >= LIMIAR_CRITICO_DIAS) faixa = 'critico';
  else if (diasSemComprar >= LIMIAR_ATENCAO_DIAS) faixa = 'atencao';

  const atrasado = ritmoDias !== null && diasSemComprar !== null && diasSemComprar > ritmoDias;
  const { atual, base, quedaPct } = calcularQueda(doCliente, hoje);

  return {
    comercio,
    datasCompra,
    ultimaCompra,
    diasSemComprar,
    ritmoDias,
    faixa,
    atrasado,
    volumeAtual: atual,
    volumeBase: base,
    quedaPct,
    temQueda: quedaPct !== null && quedaPct >= LIMIAR_QUEDA_PCT,
  };
}

export const situacoesDaCarteira = (comercios: Comercio[], vendas: Venda[], hoje: string = hojeISO()): SituacaoCliente[] =>
  comercios.filter((c) => c.ativo).map((c) => situacaoDoCliente(c, vendas, hoje));

/* ------------------------------------------------------------------ *
 * Indicadores agregados
 * ------------------------------------------------------------------ */

/** Frequência média de compras: média, entre os clientes com ritmo conhecido, dos dias entre pedidos. */
export function frequenciaMedia(situacoes: SituacaoCliente[]): { dias: number | null; clientes: number } {
  const comRitmo = situacoes.filter((s) => s.ritmoDias !== null);
  if (!comRitmo.length) return { dias: null, clientes: 0 };
  const soma = comRitmo.reduce((a, s) => a + (s.ritmoDias ?? 0), 0);
  return { dias: soma / comRitmo.length, clientes: comRitmo.length };
}

/**
 * Taxa de recuperação de inativos no mês: dos clientes que JÁ HAVIAM comprado e estavam
 * inativos (60+ dias sem comprar) no primeiro dia do mês, quantos voltaram a comprar no mês.
 */
export function taxaRecuperacao(
  comercios: Comercio[],
  vendas: Venda[],
  periodo: { data_inicio: string; data_fim: string },
): { inativosNoInicio: number; recuperados: number; pct: number | null } {
  const limite = somarDiasISO(periodo.data_inicio, -LIMIAR_INATIVO_DIAS);
  let inativosNoInicio = 0;
  let recuperados = 0;
  for (const c of comercios) {
    if (!c.ativo) continue;
    const datas = datasDeCompra(vendas, c.id);
    const antes = datas.filter((d) => d < periodo.data_inicio);
    if (!antes.length) continue; // nunca tinha comprado: não é "voltar a comprar"
    const ultimaAntes = antes[antes.length - 1];
    if (ultimaAntes > limite) continue; // comprou há menos de 60 dias do início do mês: não era inativo
    inativosNoInicio += 1;
    if (datas.some((d) => d >= periodo.data_inicio && d <= periodo.data_fim)) recuperados += 1;
  }
  return { inativosNoInicio, recuperados, pct: inativosNoInicio ? (recuperados / inativosNoInicio) * 100 : null };
}

/**
 * Taxa de troca de mercadoria: valor trocado / valor vendido no período. Usa valor (preço de
 * venda congelado em cada perda), não quantidade, porque vendas são em caixas e perdas em pacotes.
 */
export function taxaTroca(
  vendas: Venda[],
  perdas: Perda[],
  periodo: { data_inicio: string; data_fim: string },
  comercioId?: string,
): { vendido: number; trocado: number; pct: number | null } {
  const dentro = (d: string) => d >= periodo.data_inicio && d <= periodo.data_fim;
  const vendido = vendas
    .filter((v) => dentro(v.data_venda) && (!comercioId || v.comercio_id === comercioId))
    .reduce((a, v) => a + v.valor_total, 0);
  const trocado = perdas
    .filter((p) => dentro(p.data_perda) && (!comercioId || p.comercio_id === comercioId))
    .reduce((a, p) => a + p.valor_faturamento, 0);
  return { vendido, trocado, pct: vendido ? (trocado / vendido) * 100 : null };
}

/* ------------------------------------------------------------------ *
 * Mix de produtos por cliente
 * ------------------------------------------------------------------ */
export interface MixCliente {
  comprando: { produto: Produto; ultimaCompra: string }[];
  pararam: { produto: Produto; ultimaCompra: string }[];
  nunca: Produto[];
}

export function mixDoCliente(comercioId: string, vendas: Venda[], produtos: Produto[], hoje: string = hojeISO()): MixCliente {
  const corte = somarDiasISO(hoje, -JANELA_MIX_DIAS);
  const ultimaPorProduto = new Map<string, string>();
  for (const v of vendas) {
    if (v.comercio_id !== comercioId) continue;
    const atual = ultimaPorProduto.get(v.produto_id);
    if (!atual || v.data_venda > atual) ultimaPorProduto.set(v.produto_id, v.data_venda);
  }
  const mix: MixCliente = { comprando: [], pararam: [], nunca: [] };
  for (const p of produtos) {
    if (!p.ativo) continue;
    const ultima = ultimaPorProduto.get(p.id);
    if (!ultima) mix.nunca.push(p);
    else if (ultima >= corte) mix.comprando.push({ produto: p, ultimaCompra: ultima });
    else mix.pararam.push({ produto: p, ultimaCompra: ultima });
  }
  mix.comprando.sort((a, b) => b.ultimaCompra.localeCompare(a.ultimaCompra));
  mix.pararam.sort((a, b) => b.ultimaCompra.localeCompare(a.ultimaCompra));
  return mix;
}

/* ------------------------------------------------------------------ *
 * Alertas e tarefas
 * ------------------------------------------------------------------ */
export interface AlertaCarteira {
  chave: string;
  tipo: TipoAlertaCarteira;
  comercio: Comercio;
  ultimaCompra: string | null;
  /** Frase pronta para a tela, ex.: "Sem comprar há 52 dias — o ritmo dele é a cada 14". */
  descricao: string;
  /** Maior = mais urgente. */
  gravidade: number;
}

export const chaveAlerta = (comercioId: string, tipo: TipoAlertaCarteira, ultimaCompra: string | null): string =>
  `${comercioId}|${tipo}|${ultimaCompra ?? ''}`;

const arred = (n: number): string => String(Math.round(n));

/**
 * Alertas ABERTOS: a condição vale hoje E ninguém marcou como feito para esta mesma última compra.
 * Se o cliente comprar, `ultimaCompra` muda → a condição é reavaliada e o alerta antigo some sozinho.
 * Cliente que nunca comprou não gera alerta (ainda não há ritmo nem volume a recuperar).
 */
export function alertasAbertos(situacoes: SituacaoCliente[], tarefasFeitas: Tarefa[]): AlertaCarteira[] {
  const feitas = new Set(tarefasFeitas.map((t) => chaveAlerta(t.comercio_id, t.tipo, t.ref_compra)));
  const alertas: AlertaCarteira[] = [];

  for (const s of situacoes) {
    if (s.diasSemComprar === null) continue;
    const base = { comercio: s.comercio, ultimaCompra: s.ultimaCompra };
    const dias = s.diasSemComprar;

    if (s.faixa === 'inativo') {
      alertas.push({
        ...base,
        tipo: 'inativo',
        chave: chaveAlerta(s.comercio.id, 'inativo', s.ultimaCompra),
        descricao: `Inativo: ${dias} dias sem comprar.`,
        gravidade: 300 + dias,
      });
    } else if (s.faixa === 'critico' || s.faixa === 'atencao' || s.atrasado) {
      const ritmo = s.ritmoDias !== null ? ` O ritmo dele é comprar a cada ${arred(s.ritmoDias)} dias.` : '';
      alertas.push({
        ...base,
        tipo: 'atrasado',
        chave: chaveAlerta(s.comercio.id, 'atrasado', s.ultimaCompra),
        descricao: `Atrasado: ${dias} dias sem comprar.${ritmo}`,
        gravidade: (s.faixa === 'critico' ? 200 : 100) + dias,
      });
    }

    // Queda de volume só vira alerta separado se o cliente ainda está comprando; quem já parou
    // aparece como inativo/atrasado e não precisa de um segundo aviso dizendo "caiu 100%".
    if (s.temQueda && s.quedaPct !== null && s.faixa !== 'inativo' && s.faixa !== 'critico') {
      alertas.push({
        ...base,
        tipo: 'queda',
        chave: chaveAlerta(s.comercio.id, 'queda', s.ultimaCompra),
        descricao: `Queda de ${arred(s.quedaPct)}% no volume: ${fmtBRLCompact(s.volumeAtual)} nos últimos 30 dias contra ${fmtBRLCompact(s.volumeBase)} de média mensal.`,
        gravidade: 50 + s.quedaPct / 2,
      });
    }
  }

  return alertas.filter((a) => !feitas.has(a.chave)).sort((a, b) => b.gravidade - a.gravidade);
}

export const LABEL_ALERTA: Record<TipoAlertaCarteira, string> = {
  inativo: 'Inativo',
  atrasado: 'Atrasado',
  queda: 'Queda de volume',
};
