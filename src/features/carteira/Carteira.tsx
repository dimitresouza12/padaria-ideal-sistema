import { useMemo, useRef, useState } from 'react';
import { useAuthStore } from '@/store/useAuthStore';
import { useDataStore } from '@/store/useDataStore';
import { useToastStore } from '@/store/useToastStore';
import { useUiStore } from '@/store/useUiStore';
import { Button, Card, EmptyState, Modal, ProgressBar, SectionLabel, StatCard, SubTabs, Tag } from '@/components/ui';
import { REGIOES } from '@/features/comercios/Comercios';
import { fmtBRLCompact, fmtData, fmtPct } from '@/lib/format';
import { progressoMeta } from '@/lib/metas';
import { rangeDoMes, rotuloMesExtenso } from '@/lib/periodo';
import {
  JANELA_MIX_DIAS,
  LABEL_ALERTA,
  LIMIAR_INATIVO_DIAS,
  LIMIAR_QUEDA_PCT,
  alertasAbertos,
  frequenciaMedia,
  hojeISO,
  mixDoCliente,
  situacoesDaCarteira,
  taxaRecuperacao,
  taxaTroca,
  type AlertaCarteira,
  type SituacaoCliente,
} from '@/lib/carteira';
import type { Comercio } from '@/types';

type SubAba = 'alertas' | 'clientes' | 'prospeccao';

const arred1 = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });

/**
 * Carteira de clientes: Alertas e tarefas · Saúde da carteira (frequência, queda, troca,
 * mix, recuperação) · Prospecção. O vendedor enxerga só a própria carteira; o gestor vê
 * tudo e pode filtrar por vendedor. Toda a matemática está em src/lib/carteira.ts.
 */
export function Carteira() {
  const usuario = useAuthStore((s) => s.usuario)!;
  const { comercios, vendas, tarefas, usuarios } = useDataStore();
  const periodoMes = useUiStore((s) => s.periodoMes);
  const ehAdmin = usuario.perfil === 'admin';

  const [subAba, setSubAba] = useState<SubAba>('alertas');
  const [filtroVendedor, setFiltroVendedor] = useState('__todos__');

  const vendedores = usuarios.filter((u) => u.perfil === 'vendedor');
  const hoje = hojeISO();

  // Escopo da carteira: vendedor = só os clientes dele; gestor = todos (ou o vendedor filtrado).
  const carteira = useMemo(
    () =>
      comercios.filter((c) => {
        if (!c.ativo) return false;
        if (!ehAdmin) return c.vendedor_id === usuario.id;
        if (filtroVendedor === '__todos__') return true;
        if (filtroVendedor === '__sem_vendedor__') return c.vendedor_id === null;
        return c.vendedor_id === filtroVendedor;
      }),
    [comercios, ehAdmin, usuario.id, filtroVendedor],
  );

  const situacoes = useMemo(() => situacoesDaCarteira(carteira, vendas, hoje), [carteira, vendas, hoje]);
  const alertas = useMemo(() => alertasAbertos(situacoes, tarefas), [situacoes, tarefas]);

  const abas = [
    { id: 'alertas', titulo: 'Alertas e tarefas', badge: alertas.length },
    { id: 'clientes', titulo: 'Saúde da carteira' },
    { id: 'prospeccao', titulo: 'Prospecção' },
  ];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SubTabs abas={abas} ativa={subAba} onSelecionar={(id) => setSubAba(id as SubAba)} />
        {ehAdmin && subAba !== 'prospeccao' && (
          <select
            className="field !w-auto py-1.5 text-[12.5px]"
            value={filtroVendedor}
            onChange={(e) => setFiltroVendedor(e.target.value)}
          >
            <option value="__todos__">Todos os vendedores</option>
            <option value="__sem_vendedor__">Sem vendedor</option>
            {vendedores.map((v) => (
              <option key={v.id} value={v.id}>{v.nome}</option>
            ))}
          </select>
        )}
      </div>

      {subAba === 'alertas' && <AbaAlertas alertas={alertas} ehAdmin={ehAdmin} />}
      {subAba === 'clientes' && (
        <AbaClientes situacoes={situacoes} carteira={carteira} periodoMes={periodoMes} />
      )}
      {subAba === 'prospeccao' && <AbaProspeccao />}
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * Alertas e tarefas
 * ------------------------------------------------------------------ */
function AbaAlertas({ alertas, ehAdmin }: { alertas: AlertaCarteira[]; ehAdmin: boolean }) {
  const usuario = useAuthStore((s) => s.usuario)!;
  const { tarefas, comercios, usuarios } = useDataStore();
  const concluirTarefa = useDataStore((s) => s.concluirTarefa);
  const notificar = useToastStore((s) => s.notificar);
  const [alvo, setAlvo] = useState<AlertaCarteira | null>(null);
  const [anotacao, setAnotacao] = useState('');
  const [salvando, setSalvando] = useState(false);
  const salvandoRef = useRef(false);

  const nomeComercio = (id: string) => comercios.find((c) => c.id === id)?.razao_social ?? '—';
  const nomeUsuario = (id: string) => usuarios.find((u) => u.id === id)?.nome ?? '—';
  const nomeDono = (c: Comercio) => (c.vendedor_id ? nomeUsuario(c.vendedor_id) : 'Sem vendedor');
  const feitas = tarefas.slice(0, 8);
  const tom = (t: AlertaCarteira['tipo']) => (t === 'inativo' ? 'bad' : t === 'atrasado' ? 'warn' : 'accent');

  const abrir = (a: AlertaCarteira) => {
    setAlvo(a);
    setAnotacao('');
  };

  const concluir = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!alvo || salvandoRef.current) return;
    salvandoRef.current = true;
    setSalvando(true);
    try {
      await concluirTarefa({
        comercio_id: alvo.comercio.id,
        vendedor_id: usuario.id,
        tipo: alvo.tipo,
        ref_compra: alvo.ultimaCompra,
        anotacao,
      });
      notificar('Tarefa marcada como feita.');
      setAlvo(null);
    } catch {
      notificar('Não foi possível salvar a tarefa. Verifique sua conexão e tente novamente.', 'bad');
    } finally {
      salvandoRef.current = false;
      setSalvando(false);
    }
  };

  return (
    <>
      <div>
        <SectionLabel>Tarefas em aberto ({alertas.length})</SectionLabel>
        {alertas.length === 0 ? (
          <Card>
            <EmptyState>Nenhum alerta em aberto. A carteira está em dia.</EmptyState>
          </Card>
        ) : (
          <div className="flex flex-col gap-2.5">
            {alertas.map((a) => (
              <Card key={a.chave} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[13.5px] font-bold">{a.comercio.razao_social}</span>
                    <Tag tone={tom(a.tipo)}>{LABEL_ALERTA[a.tipo]}</Tag>
                    {ehAdmin && <span className="text-[11.5px] text-ink-muted">Vendedor: {nomeDono(a.comercio)}</span>}
                  </div>
                  <div className="mt-1 text-[12.5px] text-ink-soft">{a.descricao}</div>
                  <div className="mt-0.5 text-[11.5px] text-ink-muted">
                    Última compra: {a.ultimaCompra ? fmtData(a.ultimaCompra) : '—'}
                  </div>
                </div>
                <Button size="sm" variant="secondary" onClick={() => abrir(a)}>Marcar como feita</Button>
              </Card>
            ))}
          </div>
        )}
        <div className="mt-2 text-[11.5px] text-ink-muted">
          A tarefa some sozinha se o cliente comprar antes de você marcar como feita.
        </div>
      </div>

      {feitas.length > 0 && (
        <div>
          <SectionLabel>Últimas tarefas concluídas</SectionLabel>
          <Card className="divide-y divide-line">
            {feitas.map((t) => (
              <div key={t.id} className="px-4 py-3 text-[12.5px]">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">{nomeComercio(t.comercio_id)}</span>
                  <Tag tone="neutral">{LABEL_ALERTA[t.tipo]}</Tag>
                  <span className="text-ink-muted">
                    {nomeUsuario(t.vendedor_id)} · {fmtData(t.concluida_em.slice(0, 10))}
                  </span>
                </div>
                {t.anotacao && <div className="mt-1 text-ink-soft">{t.anotacao}</div>}
              </div>
            ))}
          </Card>
        </div>
      )}

      <Modal aberto={alvo !== null} titulo={alvo ? `Concluir: ${alvo.comercio.razao_social}` : ''} onFechar={() => setAlvo(null)}>
        <form onSubmit={concluir} className="flex flex-col gap-4">
          {alvo && <div className="text-[12.5px] text-ink-soft">{alvo.descricao}</div>}
          <div>
            <label className="field-label">
              O que rolou? <span className="font-normal normal-case text-ink-muted">(opcional)</span>
            </label>
            <textarea
              className="field min-h-[96px]"
              value={anotacao}
              onChange={(e) => setAnotacao(e.target.value)}
              placeholder="Ex.: liguei, vai pedir na sexta / estava sem estoque / fechou com outro fornecedor"
            />
          </div>
          <div className="flex justify-end gap-2 border-t border-line pt-4">
            <Button type="button" variant="ghost" onClick={() => setAlvo(null)}>Cancelar</Button>
            <Button type="submit" disabled={salvando}>{salvando ? 'Salvando…' : 'Marcar como feita'}</Button>
          </div>
        </form>
      </Modal>
    </>
  );
}

/* ------------------------------------------------------------------ *
 * Saúde da carteira
 * ------------------------------------------------------------------ */
function AbaClientes({
  situacoes,
  carteira,
  periodoMes,
}: {
  situacoes: SituacaoCliente[];
  carteira: Comercio[];
  periodoMes: string;
}) {
  const { vendas, perdas } = useDataStore();
  const periodo = useMemo(() => rangeDoMes(periodoMes), [periodoMes]);
  const [mixDe, setMixDe] = useState<Comercio | null>(null);

  const freq = useMemo(() => frequenciaMedia(situacoes), [situacoes]);
  const recup = useMemo(() => taxaRecuperacao(carteira, vendas, periodo), [carteira, vendas, periodo]);
  const troca = useMemo(() => {
    const ids = new Set(carteira.map((c) => c.id));
    return taxaTroca(
      vendas.filter((v) => ids.has(v.comercio_id)),
      perdas.filter((p) => ids.has(p.comercio_id)),
      periodo,
    );
  }, [vendas, perdas, carteira, periodo]);

  const comQueda = situacoes.filter((s) => s.temQueda).length;
  const inativos = situacoes.filter((s) => s.faixa === 'inativo').length;
  const atrasados = situacoes.filter((s) => s.atrasado || s.faixa === 'critico' || s.faixa === 'atencao').length;

  const ordenadas = useMemo(
    () => [...situacoes].sort((a, b) => (b.diasSemComprar ?? Infinity) - (a.diasSemComprar ?? Infinity)),
    [situacoes],
  );

  const tagsSituacao = (s: SituacaoCliente) => {
    if (s.faixa === 'sem_compra') return <Tag tone="bad">Nunca comprou</Tag>;
    return (
      <div className="flex flex-wrap items-center gap-1.5">
        {s.faixa === 'inativo' && <Tag tone="bad">Inativo · {s.diasSemComprar}d</Tag>}
        {s.faixa === 'critico' && <Tag tone="bad">{s.diasSemComprar}d sem comprar</Tag>}
        {s.faixa === 'atencao' && <Tag tone="warn">{s.diasSemComprar}d sem comprar</Tag>}
        {s.faixa === 'em_dia' && <Tag tone="good">Comprou há {s.diasSemComprar}d</Tag>}
        {s.atrasado && s.faixa !== 'inativo' && <Tag tone="warn">Atrasado</Tag>}
      </div>
    );
  };

  const volumeCelula = (s: SituacaoCliente) => {
    if (s.quedaPct === null) return <span className="text-ink-muted">—</span>;
    const caiu = s.quedaPct > 0;
    return (
      <span className={`font-semibold tabular-nums ${s.temQueda ? 'text-bad' : caiu ? 'text-ink-soft' : 'text-good'}`}>
        {caiu ? '▼' : '▲'} {arred1(Math.abs(s.quedaPct))}%
      </span>
    );
  };

  const trocaCliente = (id: string) => taxaTroca(vendas, perdas, periodo, id);

  return (
    <>
      <div>
        <SectionLabel>Indicadores — {rotuloMesExtenso(periodoMes)}</SectionLabel>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            rotulo="Frequência média de compra"
            valor={freq.dias !== null ? `a cada ${arred1(freq.dias)} dias` : '—'}
            faixa="accent"
            contexto={
              freq.clientes
                ? `Média de ${freq.clientes} cliente(s) com 3+ compras · ${atrasados} fora do ritmo`
                : 'Precisa de clientes com 3 ou mais compras'
            }
          />
          <StatCard
            rotulo="Recuperação de inativos"
            valor={recup.pct !== null ? fmtPct(recup.pct) : '—'}
            faixa={recup.pct !== null && recup.pct > 0 ? 'good' : 'accent'}
            contexto={
              recup.inativosNoInicio
                ? `${recup.recuperados} de ${recup.inativosNoInicio} inativo(s) voltaram a comprar no mês`
                : `Nenhum cliente inativo (${LIMIAR_INATIVO_DIAS}+ dias) no início do mês`
            }
          />
          <StatCard
            rotulo="Queda no volume de compras"
            valor={String(comQueda)}
            faixa={comQueda ? 'bad' : 'good'}
            contexto={`Cliente(s) com queda de ${LIMIAR_QUEDA_PCT}%+ (últimos 30 dias vs média dos 3 meses antes)`}
          />
          <StatCard
            rotulo="Taxa de troca de mercadoria"
            valor={troca.pct !== null ? fmtPct(troca.pct) : '—'}
            faixa={troca.pct !== null && troca.pct > 0 ? 'bad' : 'good'}
            contexto={`${fmtBRLCompact(troca.trocado)} trocados de ${fmtBRLCompact(troca.vendido)} vendidos no mês`}
          />
        </div>
        <div className="mt-2 text-[11.5px] text-ink-muted">
          {inativos} cliente(s) inativo(s) hoje. Indicadores de recuperação e troca seguem o mês escolhido no topo da tela.
        </div>
      </div>

      <div>
        <SectionLabel>Clientes ({situacoes.length})</SectionLabel>
        {ordenadas.length === 0 ? (
          <Card><EmptyState>Nenhum cliente na carteira.</EmptyState></Card>
        ) : (
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-line-strong text-left text-[10.5px] font-bold uppercase tracking-wider text-ink-muted">
                    <th className="px-4 py-2.5">Cliente</th>
                    <th className="px-4 py-2.5">Última compra</th>
                    <th className="px-4 py-2.5">Ritmo</th>
                    <th className="px-4 py-2.5">Situação</th>
                    <th className="px-4 py-2.5">Volume (30d)</th>
                    <th className="px-4 py-2.5">Troca (mês)</th>
                    <th className="px-4 py-2.5" />
                  </tr>
                </thead>
                <tbody>
                  {ordenadas.map((s) => {
                    const t = trocaCliente(s.comercio.id);
                    return (
                      <tr key={s.comercio.id} className="border-b border-line text-[13px] last:border-0">
                        <td className="px-4 py-3 font-semibold">{s.comercio.razao_social}</td>
                        <td className="px-4 py-3 tabular-nums">{fmtData(s.ultimaCompra)}</td>
                        <td className="px-4 py-3 tabular-nums text-ink-soft">
                          {s.ritmoDias !== null ? `a cada ${arred1(s.ritmoDias)}d` : '—'}
                        </td>
                        <td className="px-4 py-3">{tagsSituacao(s)}</td>
                        <td className="px-4 py-3">{volumeCelula(s)}</td>
                        <td className="px-4 py-3 tabular-nums text-ink-soft">{t.pct !== null ? fmtPct(t.pct) : '—'}</td>
                        <td className="px-4 py-3 text-right">
                          <Button size="sm" variant="secondary" onClick={() => setMixDe(s.comercio)}>Mix</Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        )}
      </div>

      <ModalMix comercio={mixDe} onFechar={() => setMixDe(null)} />
    </>
  );
}

function ModalMix({ comercio, onFechar }: { comercio: Comercio | null; onFechar: () => void }) {
  const { vendas, produtos } = useDataStore();
  const mix = useMemo(
    () => (comercio ? mixDoCliente(comercio.id, vendas, produtos) : null),
    [comercio, vendas, produtos],
  );

  const Bloco = ({ titulo, vazio, children }: { titulo: string; vazio: string; children: React.ReactNode[] }) => (
    <div>
      <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-ink-muted">{titulo}</div>
      {children.length ? (
        <div className="flex flex-col gap-1">{children}</div>
      ) : (
        <div className="text-[12.5px] text-ink-muted">{vazio}</div>
      )}
    </div>
  );

  return (
    <Modal aberto={comercio !== null} titulo={comercio ? `Mix de ${comercio.razao_social}` : ''} onFechar={onFechar}>
      {mix && (
        <div className="flex flex-col gap-5">
          <Bloco titulo={`Compra (últimos ${JANELA_MIX_DIAS} dias)`} vazio="Nenhum produto nesse período.">
            {mix.comprando.map(({ produto, ultimaCompra }) => (
              <div key={produto.id} className="flex items-center justify-between rounded-lg border border-line px-3 py-1.5 text-[12.5px]">
                <span className="font-medium">{produto.nome}</span>
                <span className="text-ink-muted">{fmtData(ultimaCompra)}</span>
              </div>
            ))}
          </Bloco>
          <Bloco titulo="Parou de comprar" vazio="Nenhum produto parado.">
            {mix.pararam.map(({ produto, ultimaCompra }) => (
              <div key={produto.id} className="flex items-center justify-between rounded-lg border border-line bg-warn-tint px-3 py-1.5 text-[12.5px]">
                <span className="font-medium">{produto.nome}</span>
                <span className="text-ink-muted">última em {fmtData(ultimaCompra)}</span>
              </div>
            ))}
          </Bloco>
          <Bloco titulo="Nunca levou" vazio="Já levou todos os produtos do catálogo.">
            {mix.nunca.map((p) => (
              <div key={p.id} className="rounded-lg border border-line px-3 py-1.5 text-[12.5px] font-medium">
                {p.nome}
              </div>
            ))}
          </Bloco>
          <div className="text-[11.5px] text-ink-muted">
            O sistema sabe o que foi vendido, não o que foi oferecido — por isso a lista mostra compra, parada e o que nunca saiu.
          </div>
        </div>
      )}
    </Modal>
  );
}

/* ------------------------------------------------------------------ *
 * Prospecção
 * ------------------------------------------------------------------ */
function AbaProspeccao() {
  const usuario = useAuthStore((s) => s.usuario)!;
  const { metas, comercios, vendas, perdas, visitas, usuarios } = useDataStore();
  const criarComercio = useDataStore((s) => s.criarComercio);
  const notificar = useToastStore((s) => s.notificar);
  const ehAdmin = usuario.perfil === 'admin';
  const hoje = hojeISO();

  const [aberto, setAberto] = useState(false);
  const [form, setForm] = useState({ razao_social: '', telefone: '', regiao: 'Centro', vendedor_id: usuario.id });
  const [salvando, setSalvando] = useState(false);
  const salvandoRef = useRef(false);

  const vendedoresAtivos = usuarios.filter((u) => u.perfil === 'vendedor' && u.ativo);
  const vendedoresVisiveis = ehAdmin ? vendedoresAtivos : vendedoresAtivos.filter((v) => v.id === usuario.id);

  // Metas de prospecção vigentes hoje (ou, na falta, a mais recente) por vendedor.
  const linhas = vendedoresVisiveis.map((v) => {
    const dele = metas.filter((m) => m.metrica === 'prospeccao' && m.vendedor_id === v.id);
    const meta =
      dele.find((m) => m.data_inicio <= hoje && hoje <= m.data_fim) ??
      [...dele].sort((a, b) => b.data_fim.localeCompare(a.data_fim))[0] ??
      null;
    const prog = meta ? progressoMeta(meta, { vendas, visitas, perdas, comercios }) : null;
    const prospectados = meta
      ? comercios
          .filter((c) => c.vendedor_id === v.id && c.data_cadastro && c.data_cadastro >= meta.data_inicio && c.data_cadastro <= meta.data_fim)
          .sort((a, b) => (b.data_cadastro ?? '').localeCompare(a.data_cadastro ?? ''))
      : [];
    return { vendedor: v, meta, prog, prospectados };
  });

  const registrar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (salvandoRef.current) return;
    salvandoRef.current = true;
    setSalvando(true);
    try {
      await criarComercio({
        razao_social: form.razao_social.trim(),
        cnpj: '',
        telefone: form.telefone.trim(),
        regiao: form.regiao,
        vendedor_id: ehAdmin ? form.vendedor_id : usuario.id,
      });
      notificar('Cliente prospectado registrado.');
      setAberto(false);
      setForm({ razao_social: '', telefone: '', regiao: 'Centro', vendedor_id: usuario.id });
    } catch {
      notificar('Não foi possível registrar o cliente. Verifique sua conexão e tente novamente.', 'bad');
    } finally {
      salvandoRef.current = false;
      setSalvando(false);
    }
  };

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SectionLabel>Taxa de prospecção por vendedor</SectionLabel>
        <Button onClick={() => { setForm((f) => ({ ...f, vendedor_id: ehAdmin ? vendedoresAtivos[0]?.id ?? usuario.id : usuario.id })); setAberto(true); }}>
          + Registrar cliente prospectado
        </Button>
      </div>

      {linhas.length === 0 ? (
        <Card><EmptyState>Nenhum vendedor ativo.</EmptyState></Card>
      ) : (
        <div className="flex flex-col gap-4">
          {linhas.map(({ vendedor, meta, prog, prospectados }) => {
            const pct = prog?.pct ?? 0;
            const batida = pct >= 100;
            return (
              <Card key={vendedor.id} className="p-5">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-bold">{vendedor.nome}</div>
                  {meta && prog && meta.valor_alvo > 0 ? (
                    <Tag tone={batida ? 'good' : 'accent'}>{fmtPct(pct)}</Tag>
                  ) : (
                    <Tag tone="neutral">Sem meta de prospecção</Tag>
                  )}
                </div>
                {meta && prog && meta.valor_alvo > 0 ? (
                  <>
                    <div className="mb-2 text-xs text-ink-muted">
                      {meta.nome} · {fmtData(meta.data_inicio)} a {fmtData(meta.data_fim)}
                    </div>
                    <ProgressBar pct={pct} tone={batida ? 'good' : 'accent'} />
                    <div className="mt-2 flex justify-between text-[11.5px] text-ink-muted">
                      <span>{Math.round(prog.atingido)} de {meta.valor_alvo} clientes novos</span>
                      <span>{batida ? 'Meta atingida' : `Faltam ${Math.max(meta.valor_alvo - Math.round(prog.atingido), 0)}`}</span>
                    </div>
                  </>
                ) : (
                  <div className="text-xs text-ink-muted">
                    {ehAdmin
                      ? 'Crie uma meta com a métrica "Prospecção" na aba Metas (ex.: 10 clientes novos no mês).'
                      : 'O gestor ainda não definiu uma meta de prospecção para você.'}
                  </div>
                )}
                {prospectados.length > 0 && (
                  <div className="mt-3 flex flex-col gap-1 border-t border-line pt-3">
                    {prospectados.map((c) => (
                      <div key={c.id} className="flex items-center justify-between text-[12.5px]">
                        <span className="font-medium">{c.razao_social}</span>
                        <span className="text-ink-muted">{c.regiao} · {fmtData(c.data_cadastro ?? null)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      <Modal aberto={aberto} titulo="Registrar cliente prospectado" onFechar={() => setAberto(false)}>
        <form onSubmit={registrar} className="flex flex-col gap-4">
          <div>
            <label className="field-label">Razão social / Nome fantasia</label>
            <input
              className="field"
              value={form.razao_social}
              onChange={(e) => setForm((f) => ({ ...f, razao_social: e.target.value }))}
              placeholder="Ex: Mercado Boa Vista"
              required
            />
          </div>
          <div>
            <label className="field-label">Telefone <span className="font-normal normal-case text-ink-muted">(opcional)</span></label>
            <input className="field" value={form.telefone} onChange={(e) => setForm((f) => ({ ...f, telefone: e.target.value }))} />
          </div>
          <div>
            <label className="field-label">Bairro/Distrito</label>
            <select className="field" value={form.regiao} onChange={(e) => setForm((f) => ({ ...f, regiao: e.target.value }))}>
              {REGIOES.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
          </div>
          {ehAdmin && (
            <div>
              <label className="field-label">Vendedor</label>
              <select className="field" value={form.vendedor_id} onChange={(e) => setForm((f) => ({ ...f, vendedor_id: e.target.value }))}>
                {vendedoresAtivos.map((v) => <option key={v.id} value={v.id}>{v.nome}</option>)}
              </select>
            </div>
          )}
          <div className="text-[11.5px] text-ink-muted">
            O cliente entra na carteira de quem registrou e conta para a meta de prospecção da data de hoje.
          </div>
          <div className="flex justify-end gap-2 border-t border-line pt-4">
            <Button type="button" variant="ghost" onClick={() => setAberto(false)}>Cancelar</Button>
            <Button type="submit" disabled={salvando}>{salvando ? 'Salvando…' : 'Registrar'}</Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
