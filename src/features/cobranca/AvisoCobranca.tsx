import { useCallback, useEffect, useState } from 'react';
import { Modal } from '@/components/ui';
import {
  buscarAviso,
  cobrancaConfigurada,
  origemDoCheckout,
  urlDoCheckout,
  type AvisoCobrancaDados,
} from './cobranca';

const MIN_30 = 30 * 60 * 1000;

const brl = (centavos: number) => (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

function dataBr(iso: string) {
  const [, m, d] = iso.split('-');
  return `${d}/${m}`;
}

function texto(a: AvisoCobrancaDados) {
  switch (a.estado) {
    case 'vence_em_breve':
      return `A mensalidade do sistema vence em ${dataBr(a.vencimento)} (${brl(a.valorCentavos)}).`;
    case 'vence_hoje':
      return `A mensalidade do sistema vence hoje (${brl(a.valorCentavos)}).`;
    case 'atrasada':
      return `A mensalidade do sistema está atrasada há ${a.diasAtraso} ${a.diasAtraso === 1 ? 'dia' : 'dias'} (${brl(a.valorCentavos)}). O sistema continua funcionando normalmente.`;
    default:
      return '';
  }
}

const TOM: Record<'vence_em_breve' | 'vence_hoje' | 'atrasada', string> = {
  vence_em_breve: 'border-gold-soft bg-accent-wash text-accent-dark',
  vence_hoje: 'border-gold-soft bg-warn-tint text-warn',
  atrasada: 'border-bad/30 bg-bad-tint text-bad',
};

/**
 * Faixa de aviso da mensalidade, só para o admin (o vendedor nunca vê). Fechável:
 * volta no próximo login. A partir do dia seguinte ao vencimento fica vermelha.
 * Nunca bloqueia nenhuma tela.
 */
export function AvisoCobranca() {
  const [aviso, setAviso] = useState<AvisoCobrancaDados | null>(null);
  const [dispensado, setDispensado] = useState(false);
  const [aberto, setAberto] = useState(false);
  const [pago, setPago] = useState(false);
  // Guarda o código para o modal seguir aberto (mostrando "Pagamento confirmado") depois que o aviso some.
  const [codigoAberto, setCodigoAberto] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    setAviso(await buscarAviso());
  }, []);

  useEffect(() => {
    if (!cobrancaConfigurada) return;
    void carregar();
    const id = setInterval(() => void carregar(), MIN_30);
    return () => clearInterval(id);
  }, [carregar]);

  // O checkout avisa por postMessage quando o pagamento é confirmado ou quando o cliente conclui.
  useEffect(() => {
    if (!aberto) return;
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== origemDoCheckout) return;
      const tipo = (e.data as { tipo?: string } | null)?.tipo;
      if (tipo === 'otimiza-pay:pago') {
        setPago(true);
        void carregar();
      }
      if (tipo === 'otimiza-pay:fechar') setAberto(false);
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [aberto, carregar]);

  if (!cobrancaConfigurada) return null;

  const mostrarFaixa = aviso && aviso.estado !== 'em_dia' && !dispensado && !pago;
  const codigo = codigoAberto ?? aviso?.codigo ?? null;

  return (
    <>
      {mostrarFaixa && (
        <div role="status" className={`flex items-center gap-3 border-b px-4 py-2.5 text-[13px] lg:px-7 ${TOM[aviso.estado as keyof typeof TOM]}`}>
          <p className="min-w-0 flex-1 leading-snug">{texto(aviso)}</p>
          <button
            type="button"
            onClick={() => {
              setCodigoAberto(aviso.codigo);
              setAberto(true);
            }}
            className="shrink-0 rounded-lg bg-accent px-3.5 py-2 text-[12px] font-bold text-white transition hover:bg-accent-dark"
          >
            Pagar
          </button>
          <button
            type="button"
            onClick={() => setDispensado(true)}
            aria-label="Dispensar aviso"
            className="shrink-0 px-1 text-[20px] leading-none opacity-60 transition hover:opacity-100"
          >
            ×
          </button>
        </div>
      )}
      {codigo && (
        <Modal aberto={aberto} titulo="Mensalidade do sistema" onFechar={() => setAberto(false)}>
          <iframe
            title="Pagamento da mensalidade"
            src={urlDoCheckout(codigo)}
            className="block w-full rounded-lg border-0"
            style={{ height: 'min(640px, 64vh)' }}
          />
        </Modal>
      )}
    </>
  );
}
