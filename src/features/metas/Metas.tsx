import { useEffect, useMemo, useRef, useState } from 'react';
import { useDataStore } from '@/store/useDataStore';
import { useToastStore } from '@/store/useToastStore';
import { Card, Button, Modal, ConfirmModal, Tag, ProgressBar, SectionLabel, EmptyState } from '@/components/ui';
import { IconEditar, IconLixeira } from '@/components/icons';
import { fmtBRLCompact, fmtData, fmtPct } from '@/lib/format';
import { rangeParaPeriodicidade, hojeISO, LABEL_PERIODICIDADE } from '@/lib/periodo';
import { progressoMeta, LABEL_METRICA, metricaEmReais } from '@/lib/metas';
import type { Comercio, Meta, MetaProduto, MetricaMeta, Perda, Periodicidade, Produto, TipoMeta, Usuario, Venda, Visita } from '@/types';

const fmtValorRotulo = (metrica: MetricaMeta): string =>
  metrica === 'ticket_medio' ? 'Ticket médio alvo (R$)'
    : metrica === 'visitas' ? 'Meta de visitas (nº)'
    : metrica === 'prospeccao' ? 'Meta de prospecção (nº de clientes novos)'
    : 'Meta de novos clientes (nº)';

export function Metas() {
  const { metas, vendas, perdas, visitas, comercios, produtos, usuarios, metasProdutosPorMeta } = useDataStore();
  const [aberto, setAberto] = useState(false);

  const ordenadas = [...metas].sort((a, b) => (b.principal ? 1 : 0) - (a.principal ? 1 : 0));
  const vendedoresAtivos = usuarios.filter((u) => u.perfil === 'vendedor' && u.ativo);
  const nomeVendedor = (id: string | null) => (id ? usuarios.find((u) => u.id === id)?.nome ?? '—' : null);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between gap-3">
        <SectionLabel>Cadastro e configuração de metas</SectionLabel>
        <Button type="button" size="sm" className="shrink-0" onClick={() => setAberto(true)}>+ Nova Meta</Button>
      </div>

      {ordenadas.length === 0 ? (
        <Card><EmptyState>Nenhuma meta cadastrada — use "Nova meta" para criar a primeira.</EmptyState></Card>
      ) : (
        <div className="flex flex-col gap-4">
          {ordenadas.map((meta) => (
            <MetaCard
              key={meta.id}
              meta={meta}
              vendas={vendas}
              perdas={perdas}
              visitas={visitas}
              comercios={comercios}
              produtos={produtos.filter((p) => p.ativo)}
              vendedores={vendedoresAtivos}
              nomeVendedor={nomeVendedor(meta.vendedor_id)}
              metasProdutos={metasProdutosPorMeta[meta.id] ?? []}
            />
          ))}
        </div>
      )}

      <Modal aberto={aberto} titulo="Cadastrar Nova Meta" onFechar={() => setAberto(false)}>
        <NovaMetaForm onFechar={() => setAberto(false)} />
      </Modal>
    </div>
  );
}

/**
 * Estado do período de uma meta: periodicidade + o início escolhido (dia para semanal, mês para
 * mensal/trimestral, duas datas para personalizado) e a janela resultante. Compartilhado entre
 * a criação e a edição de meta.
 */
function usePeriodoMeta(inicial?: Pick<Meta, 'periodicidade' | 'data_inicio' | 'data_fim'>) {
  // "Hoje" real (não o HOJE fixo do mock) — padrão dos seletores quando não há período prévio.
  const hoje = hojeISO();
  const [periodicidade, setPeriodicidade] = useState<Periodicidade>(inicial?.periodicidade ?? 'semanal');
  const [dataInicioManual, setDataInicioManual] = useState(inicial?.data_inicio ?? hoje);
  const [dataFimManual, setDataFimManual] = useState(inicial?.data_fim ?? hoje);
  // Início escolhido pelo gestor: um dia (semanal) ou um mês YYYY-MM (mensal/trimestral).
  const [inicioDia, setInicioDia] = useState(inicial?.data_inicio ?? hoje);
  const [inicioMes, setInicioMes] = useState((inicial?.data_inicio ?? hoje).slice(0, 7));

  const personalizado = periodicidade === 'personalizado';
  const ancora = periodicidade === 'semanal' ? inicioDia : `${inicioMes || hoje.slice(0, 7)}-01`;
  const range = personalizado
    ? { data_inicio: dataInicioManual, data_fim: dataFimManual }
    : rangeParaPeriodicidade(periodicidade, ancora);
  const invalido = !range.data_inicio || !range.data_fim || range.data_fim < range.data_inicio;

  return {
    periodicidade, setPeriodicidade, personalizado,
    dataInicioManual, setDataInicioManual, dataFimManual, setDataFimManual,
    inicioDia, setInicioDia, inicioMes, setInicioMes,
    range, invalido,
  };
}

function CamposPeriodo({ periodo }: { periodo: ReturnType<typeof usePeriodoMeta> }) {
  const {
    periodicidade, setPeriodicidade, personalizado, dataInicioManual, setDataInicioManual,
    dataFimManual, setDataFimManual, inicioDia, setInicioDia, inicioMes, setInicioMes, range, invalido,
  } = periodo;
  return (
    <>
      <div>
        <label className="field-label">Periodicidade</label>
        <select className="field" value={periodicidade} onChange={(e) => setPeriodicidade(e.target.value as Periodicidade)}>
          {(['semanal', 'mensal', 'trimestral', 'personalizado'] as const).map((p) => (
            <option key={p} value={p}>{LABEL_PERIODICIDADE[p]}</option>
          ))}
        </select>
      </div>

      {personalizado ? (
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="field-label">Data início</label>
            <input type="date" className="field" value={dataInicioManual} onChange={(e) => setDataInicioManual(e.target.value)} required />
          </div>
          <div>
            <label className="field-label">Data fim</label>
            <input type="date" className="field" value={dataFimManual} min={dataInicioManual || undefined} onChange={(e) => setDataFimManual(e.target.value)} required />
          </div>
        </div>
      ) : (
        <div>
          {periodicidade === 'semanal' ? (
            <>
              <label className="field-label">Semana que contém o dia</label>
              <input type="date" className="field sm:w-44" value={inicioDia} onChange={(e) => setInicioDia(e.target.value)} required />
            </>
          ) : (
            <>
              <label className="field-label">{periodicidade === 'mensal' ? 'Mês de início' : 'Mês dentro do trimestre'}</label>
              <input type="month" className="field sm:w-44" value={inicioMes} onChange={(e) => setInicioMes(e.target.value)} required />
            </>
          )}
        </div>
      )}
      <div className={`text-[11.5px] ${invalido ? 'text-bad' : 'text-ink-muted'}`}>
        {invalido
          ? 'A data fim precisa ser igual ou posterior à data início.'
          : `Período da meta: ${fmtData(range.data_inicio)} a ${fmtData(range.data_fim)}`}
      </div>
    </>
  );
}

function EditarMetaForm({ meta, onFechar }: { meta: Meta; onFechar: () => void }) {
  const atualizarDadosMeta = useDataStore((s) => s.atualizarDadosMeta);
  const notificar = useToastStore((s) => s.notificar);
  const [nome, setNome] = useState(meta.nome);
  const periodo = usePeriodoMeta(meta);
  const [salvando, setSalvando] = useState(false);
  // Ref, não state: evita duplo clique síncrono barrando na mesma closure.
  const salvandoRef = useRef(false);

  const onSalvar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (salvandoRef.current || periodo.invalido || !nome.trim()) return;
    salvandoRef.current = true;
    setSalvando(true);
    try {
      await atualizarDadosMeta(meta.id, { nome: nome.trim(), periodicidade: periodo.periodicidade, ...periodo.range });
      notificar('Meta atualizada.');
      onFechar();
    } catch {
      notificar('Não foi possível atualizar a meta. Verifique sua conexão e tente novamente.', 'bad');
    } finally {
      salvandoRef.current = false;
      setSalvando(false);
    }
  };

  return (
    <form onSubmit={onSalvar} className="flex flex-col gap-4">
      <div>
        <label className="field-label">Nome da meta</label>
        <input className="field" value={nome} onChange={(e) => setNome(e.target.value)} required />
      </div>
      <CamposPeriodo periodo={periodo} />
      <div className="text-[11px] text-ink-muted">
        O valor e a métrica da meta não mudam; o progresso é recalculado para o novo período.
      </div>
      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <Button type="button" variant="ghost" onClick={onFechar}>Cancelar</Button>
        <Button type="submit" disabled={salvando || periodo.invalido}>{salvando ? 'Salvando…' : 'Salvar'}</Button>
      </div>
    </form>
  );
}

function NovaMetaForm({ onFechar }: { onFechar: () => void }) {
  const criarMeta = useDataStore((s) => s.criarMeta);
  const atualizarMeta = useDataStore((s) => s.atualizarMeta);
  const vendedoresAtivos = useDataStore((s) => s.usuarios.filter((u) => u.perfil === 'vendedor' && u.ativo));
  const notificar = useToastStore((s) => s.notificar);

  const [nome, setNome] = useState('');
  const [metrica, setMetrica] = useState<MetricaMeta>('faturamento');
  const [vendedorId, setVendedorId] = useState(vendedoresAtivos[0]?.id ?? '');
  const [valorAlvo, setValorAlvo] = useState('');
  const periodo = usePeriodoMeta();
  const [salvando, setSalvando] = useState(false);
  // Ref, não state: evita duplo clique síncrono barrando na mesma closure.
  const salvandoRef = useRef(false);

  const precisaVendedor = metrica !== 'faturamento';

  const valorNumero = Number(valorAlvo);

  const onCriar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (salvandoRef.current || (precisaVendedor && !vendedorId) || periodo.invalido || !(valorNumero > 0)) return;
    salvandoRef.current = true;
    setSalvando(true);
    try {
      const nova = await criarMeta({
        nome: nome.trim(),
        periodicidade: periodo.periodicidade,
        ...periodo.range,
        metrica,
        vendedor_id: precisaVendedor ? vendedorId : null,
      });
      await atualizarMeta(nova.id, valorNumero);
      notificar('Meta criada.');
      onFechar();
    } catch {
      notificar('Não foi possível criar a meta. Verifique sua conexão e tente novamente.', 'bad');
    } finally {
      salvandoRef.current = false;
      setSalvando(false);
    }
  };

  return (
    <form onSubmit={onCriar} className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className="field-label">Nome da meta</label>
          <input className="field" value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex: Meta da semana" required />
        </div>
        <div>
          <label className="field-label">Métrica</label>
          <select className="field" value={metrica} onChange={(e) => setMetrica(e.target.value as MetricaMeta)}>
            {(['faturamento', 'visitas', 'prospeccao', 'novos_clientes', 'ticket_medio'] as const).map((m) => (
              <option key={m} value={m}>{LABEL_METRICA[m]}</option>
            ))}
          </select>
        </div>
      </div>

      {precisaVendedor && (
        vendedoresAtivos.length === 0 ? (
          <div className="text-[11.5px] text-ink-muted">
            Nenhum vendedor ativo cadastrado — cadastre a equipe em Configurações → Equipe.
          </div>
        ) : (
          <div>
            <label className="field-label">Vendedor</label>
            <select className="field" value={vendedorId} onChange={(e) => setVendedorId(e.target.value)}>
              {vendedoresAtivos.map((v) => (
                <option key={v.id} value={v.id}>{v.nome}</option>
              ))}
            </select>
            <div className="mt-1.5 text-[11px] text-ink-muted">
              Metas de visitas, novos clientes e ticket médio são sempre individuais.
            </div>
          </div>
        )
      )}

      <CamposPeriodo periodo={periodo} />

      <div>
        <label className="field-label">
          {metrica === 'faturamento' ? 'Meta de faturamento (R$)'
            : metrica === 'ticket_medio' ? 'Ticket médio alvo (R$)'
            : metrica === 'visitas' ? 'Meta de visitas (nº)'
            : metrica === 'prospeccao' ? 'Meta de prospecção (nº de clientes novos)'
            : 'Meta de novos clientes (nº)'}
        </label>
        <input
          type="number"
          className="field sm:w-44"
          min={metricaEmReais(metrica) ? 0.01 : 1}
          step={metricaEmReais(metrica) ? 'any' : 1}
          inputMode={metricaEmReais(metrica) ? 'decimal' : 'numeric'}
          required
          value={valorAlvo}
          onChange={(e) => setValorAlvo(e.target.value)}
        />
      </div>

      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <Button type="button" variant="ghost" onClick={onFechar}>Cancelar</Button>
        <Button type="submit" disabled={salvando || (precisaVendedor && !vendedorId) || periodo.invalido}>{salvando ? 'Salvando…' : 'Criar Meta'}</Button>
      </div>
    </form>
  );
}

function MetaCard({
  meta,
  vendas,
  perdas,
  visitas,
  comercios,
  produtos,
  vendedores,
  nomeVendedor,
  metasProdutos,
}: {
  meta: Meta;
  vendas: Venda[];
  perdas: Perda[];
  visitas: Visita[];
  comercios: Comercio[];
  produtos: Produto[];
  vendedores: Usuario[];
  nomeVendedor: string | null;
  metasProdutos: MetaProduto[];
}) {
  const atualizarMeta = useDataStore((s) => s.atualizarMeta);
  const removerMeta = useDataStore((s) => s.removerMeta);
  const definirMetaPrincipal = useDataStore((s) => s.definirMetaPrincipal);
  const definirDimensaoMeta = useDataStore((s) => s.definirDimensaoMeta);
  const atualizarMetaProduto = useDataStore((s) => s.atualizarMetaProduto);
  const notificar = useToastStore((s) => s.notificar);

  const [valorInput, setValorInput] = useState(String(meta.valor_alvo));
  useEffect(() => setValorInput(String(meta.valor_alvo)), [meta.valor_alvo]);
  const [salvandoValor, setSalvandoValor] = useState(false);
  // Ref, não state: evita duplo clique síncrono barrando na mesma closure.
  const salvandoValorRef = useRef(false);
  const [editandoDimensao, setEditandoDimensao] = useState(false);
  const [confirmandoRemocao, setConfirmandoRemocao] = useState(false);
  const [editandoPeriodo, setEditandoPeriodo] = useState(false);
  const [removendo, setRemovendo] = useState(false);

  const { atingido, pct } = useMemo(
    () => progressoMeta(meta, { vendas, visitas, perdas, comercios }),
    [meta, vendas, visitas, perdas, comercios],
  );
  const emReais = metricaEmReais(meta.metrica);
  const fmtValor = (v: number) => (emReais ? fmtBRLCompact(v) : String(Math.round(v)));

  const salvarValor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (salvandoValorRef.current) return;
    salvandoValorRef.current = true;
    setSalvandoValor(true);
    try {
      await atualizarMeta(meta.id, Number(valorInput) || 0);
      notificar('Meta atualizada.');
    } catch {
      notificar('Não foi possível atualizar a meta. Verifique sua conexão e tente novamente.', 'bad');
    } finally {
      salvandoValorRef.current = false;
      setSalvandoValor(false);
    }
  };

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[13.5px] font-bold">{meta.nome}</span>
            {meta.principal && <Tag tone="accent">Principal</Tag>}
            <Tag tone="neutral">{LABEL_PERIODICIDADE[meta.periodicidade]}</Tag>
            {meta.metrica !== 'faturamento' && <Tag tone="accent">{LABEL_METRICA[meta.metrica]}</Tag>}
            {nomeVendedor && <Tag tone="neutral">{nomeVendedor}</Tag>}
          </div>
          <div className="mt-0.5 text-xs text-ink-muted">{fmtData(meta.data_inicio)} a {fmtData(meta.data_fim)}</div>
        </div>
        <div className="flex items-center gap-2">
          {!meta.principal && meta.metrica === 'faturamento' && (
            <Button variant="secondary" size="sm" onClick={() => void definirMetaPrincipal(meta.id)}>
              Tornar principal
            </Button>
          )}
          <Button variant="secondary" size="sm" onClick={() => setEditandoPeriodo(true)} aria-label={`Editar ${meta.nome}`}>
            Editar
          </Button>
          <button
            type="button"
            aria-label={`Remover ${meta.nome}`}
            onClick={() => setConfirmandoRemocao(true)}
            className="inline-flex items-center justify-center rounded-lg border border-line-strong p-1.5 text-ink-soft transition hover:border-bad-strong hover:bg-bad-tint hover:text-bad"
          >
            <IconLixeira size={14} />
          </button>
        </div>
      </div>

      <Modal aberto={editandoPeriodo} titulo="Editar meta" onFechar={() => setEditandoPeriodo(false)}>
        {editandoPeriodo && <EditarMetaForm meta={meta} onFechar={() => setEditandoPeriodo(false)} />}
      </Modal>

      <ConfirmModal
        aberto={confirmandoRemocao}
        titulo="Remover meta"
        mensagem={<>Remover <b>&quot;{meta.nome}&quot;</b>? Essa ação não pode ser desfeita.</>}
        onCancelar={() => setConfirmandoRemocao(false)}
        confirmando={removendo}
        onConfirmar={() => {
          setRemovendo(true);
          void removerMeta(meta.id)
            .then(() => notificar('Meta removida.', 'neutral'))
            .finally(() => {
              setRemovendo(false);
              setConfirmandoRemocao(false);
            });
        }}
      />

      {meta.valor_alvo > 0 && (
        <div className="mt-4 border-t border-line pt-4">
          <ProgressBar pct={pct} tone={pct >= 100 ? 'good' : 'accent'} />
          <div className="mt-1.5 flex justify-between text-[11.5px] text-ink-muted">
            <span>{fmtValor(atingido)} de {fmtValor(meta.valor_alvo)}</span>
            <span>{fmtPct(pct)}</span>
          </div>
        </div>
      )}

      {meta.metrica === 'faturamento' ? (
        <button
          type="button"
          onClick={() => setEditandoDimensao(true)}
          className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-line-strong px-3 py-1.5 text-[12.5px] font-semibold text-ink-soft transition hover:bg-plane hover:text-ink"
        >
          <IconEditar size={12} />
          {meta.dimensao === 'geral' ? 'Valor Geral' : meta.dimensao === 'por_produto' ? 'Soma por Produto' : 'Individual por Vendedor'}
        </button>
      ) : (
        <form onSubmit={salvarValor} className="mt-4 flex flex-wrap items-end gap-3 border-t border-line pt-4">
          <div className="flex-1 sm:flex-none">
            <label className="field-label">{fmtValorRotulo(meta.metrica)}</label>
            <input
              type="number"
              className="field sm:w-40"
              value={valorInput}
              min={0}
              step={emReais ? 'any' : 1}
              onChange={(e) => setValorInput(e.target.value)}
            />
          </div>
          <Button type="submit" size="sm" disabled={salvandoValor}>
            {salvandoValor ? 'Salvando…' : 'Atualizar Valor'}
          </Button>
        </form>
      )}

      <Modal aberto={editandoDimensao} titulo={`Como definir "${meta.nome}"`} onFechar={() => setEditandoDimensao(false)}>
        <div className="mb-4 grid grid-cols-3 gap-0.5 rounded-lg border border-line bg-plane p-0.5">
          {(['geral', 'por_produto', 'por_vendedor'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => void definirDimensaoMeta(meta.id, t as TipoMeta)}
              className={`rounded-md px-2 py-1.5 text-center text-[11.5px] font-bold leading-tight transition ${
                meta.dimensao === t ? 'bg-accent text-white' : 'text-ink-soft'
              }`}
            >
              {t === 'geral' ? 'Valor Geral' : t === 'por_produto' ? 'Soma por Produto' : 'Individual por Vendedor'}
            </button>
          ))}
        </div>

        {meta.dimensao === 'geral' && (
          <div>
            <div className="mb-3 text-[11.5px] text-ink-muted">Um valor único de faturamento para todo o período.</div>
            <form onSubmit={salvarValor} className="flex w-full flex-wrap items-end gap-3">
              <div className="flex-1 sm:flex-none">
                <label className="field-label">Meta de faturamento (R$)</label>
                <input
                  type="number"
                  className="field sm:w-44"
                  value={valorInput}
                  min={0}
                  step="any"
                  onChange={(e) => setValorInput(e.target.value)}
                />
              </div>
              <Button type="submit" size="sm" disabled={salvandoValor}>
                {salvandoValor ? 'Salvando…' : 'Atualizar Valor'}
              </Button>
            </form>
          </div>
        )}

        {meta.dimensao === 'por_produto' && (
          <MetasPorProduto
            produtos={produtos}
            metasProdutos={metasProdutos}
            vendas={vendas}
            onSalvar={(produtoId, valor) => atualizarMetaProduto(meta.id, produtoId, valor)}
          />
        )}

        {meta.dimensao === 'por_vendedor' && (
          <MetasPorVendedor
            vendedores={vendedores}
            vendas={vendas}
            metaId={meta.id}
          />
        )}
      </Modal>
    </Card>
  );
}

function MetasPorProduto({
  produtos,
  metasProdutos,
  vendas,
  onSalvar,
}: {
  produtos: Produto[];
  metasProdutos: { produto_id: string; valor_alvo: number }[];
  vendas: { produto_id: string; valor_total: number }[];
  onSalvar: (produtoId: string, valor: number) => Promise<void>;
}) {
  const notificar = useToastStore((s) => s.notificar);
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [salvando, setSalvando] = useState(false);
  // Ref, não state: evita duplo clique síncrono barrando na mesma closure.
  const salvandoRef = useRef(false);

  useEffect(() => {
    const iniciais: Record<string, string> = {};
    produtos.forEach((p) => {
      const alvo = metasProdutos.find((m) => m.produto_id === p.id)?.valor_alvo;
      iniciais[p.id] = alvo != null ? String(alvo) : '';
    });
    setInputs(iniciais);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [produtos.length, metasProdutos.length]);

  const vendidoPorProduto = useMemo(() => {
    const mapa: Record<string, number> = {};
    vendas.forEach((v) => {
      mapa[v.produto_id] = (mapa[v.produto_id] ?? 0) + v.valor_total;
    });
    return mapa;
  }, [vendas]);

  const salvarTudo = async () => {
    if (salvandoRef.current) return;
    salvandoRef.current = true;
    setSalvando(true);
    try {
      for (const p of produtos) {
        const valor = Number(inputs[p.id]) || 0;
        await onSalvar(p.id, valor);
      }
      notificar('Metas por produto salvas.');
    } catch {
      notificar('Não foi possível salvar as metas por produto. Verifique sua conexão e tente novamente.', 'bad');
    } finally {
      salvandoRef.current = false;
      setSalvando(false);
    }
  };

  return (
    <div>
      <div className="mb-3 text-[11.5px] text-ink-muted">A soma das metas abaixo vira o valor-alvo desta meta.</div>
      <div className="flex flex-col gap-4">
        {produtos.map((p) => {
          const vendido = vendidoPorProduto[p.id] ?? 0;
          const alvo = Number(inputs[p.id]) || 0;
          const pct = alvo ? (vendido / alvo) * 100 : 0;
          return (
            <div key={p.id} className="border-b border-line pb-4 last:border-0 last:pb-0">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[13px] font-semibold">{p.nome}</span>
                <div className="flex items-center gap-2">
                  <label className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">Meta (R$)</label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    className="field !w-32"
                    value={inputs[p.id] ?? ''}
                    onChange={(e) => setInputs((s) => ({ ...s, [p.id]: e.target.value }))}
                  />
                </div>
              </div>
              {alvo > 0 && (
                <>
                  <ProgressBar pct={pct} tone={pct >= 100 ? 'good' : 'accent'} />
                  <div className="mt-1.5 flex justify-between text-[11.5px] text-ink-muted">
                    <span>{fmtBRLCompact(vendido)} vendido</span>
                    <span>{fmtPct(pct)} da meta</span>
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>

      <div className="mt-5 flex justify-end">
        <Button size="sm" disabled={salvando} onClick={salvarTudo}>
          {salvando ? 'Salvando…' : 'Salvar Metas por Produto'}
        </Button>
      </div>
    </div>
  );
}

function MetasPorVendedor({
  vendedores,
  vendas,
  metaId,
}: {
  vendedores: Usuario[];
  vendas: Venda[];
  metaId: string;
}) {
  const atualizarMetaIndividualVendedor = useDataStore((s) => s.atualizarMetaIndividualVendedor);
  const notificar = useToastStore((s) => s.notificar);
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [salvando, setSalvando] = useState(false);
  // Ref, não state: evita duplo clique síncrono barrando na mesma closure.
  const salvandoRef = useRef(false);

  useEffect(() => {
    const iniciais: Record<string, string> = {};
    vendedores.forEach((v) => { iniciais[v.id] = String(v.meta_individual); });
    setInputs(iniciais);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vendedores.length]);

  const vendidoPorVendedor = useMemo(() => {
    const mapa: Record<string, number> = {};
    vendas.forEach((v) => {
      mapa[v.vendedor_id] = (mapa[v.vendedor_id] ?? 0) + v.valor_total;
    });
    return mapa;
  }, [vendas]);

  if (vendedores.length === 0) {
    return (
      <div className="text-[11.5px] text-ink-muted">
        Nenhum vendedor ativo cadastrado — cadastre a equipe em Configurações → Equipe.
      </div>
    );
  }

  const salvarTudo = async () => {
    if (salvandoRef.current) return;
    salvandoRef.current = true;
    setSalvando(true);
    try {
      for (const v of vendedores) {
        const valor = Number(inputs[v.id]) || 0;
        await atualizarMetaIndividualVendedor(metaId, v.id, valor);
      }
      notificar('Metas individuais salvas.');
    } catch {
      notificar('Não foi possível salvar as metas individuais. Verifique sua conexão e tente novamente.', 'bad');
    } finally {
      salvandoRef.current = false;
      setSalvando(false);
    }
  };

  return (
    <div>
      <div className="mb-3 text-[11.5px] text-ink-muted">
        A soma das metas abaixo vira o valor-alvo desta meta. É o mesmo número usado no progresso individual do
        Dashboard de cada vendedor — não é um valor separado por período.
      </div>
      <div className="flex flex-col gap-4">
        {vendedores.map((v) => {
          const vendido = vendidoPorVendedor[v.id] ?? 0;
          const alvo = Number(inputs[v.id]) || 0;
          const pct = alvo ? (vendido / alvo) * 100 : 0;
          return (
            <div key={v.id} className="border-b border-line pb-4 last:border-0 last:pb-0">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[13px] font-semibold">{v.nome}</span>
                <div className="flex items-center gap-2">
                  <label className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">Meta (R$)</label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    className="field !w-32"
                    value={inputs[v.id] ?? ''}
                    onChange={(e) => setInputs((s) => ({ ...s, [v.id]: e.target.value }))}
                  />
                </div>
              </div>
              {alvo > 0 && (
                <>
                  <ProgressBar pct={pct} tone={pct >= 100 ? 'good' : 'accent'} />
                  <div className="mt-1.5 flex justify-between text-[11.5px] text-ink-muted">
                    <span>{fmtBRLCompact(vendido)} vendido</span>
                    <span>{fmtPct(pct)} da meta</span>
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>

      <div className="mt-5 flex justify-end">
        <Button size="sm" disabled={salvando} onClick={salvarTudo}>
          {salvando ? 'Salvando…' : 'Salvar Metas Individuais'}
        </Button>
      </div>
    </div>
  );
}
