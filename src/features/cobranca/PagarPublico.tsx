import { useEffect } from 'react';
import { origemDoCheckout, urlDoCheckout } from './cobranca';

/**
 * Rota pública `/pay/<codigo>` (sem login): é o link que chega pelo WhatsApp.
 * Abre o mesmo checkout do botão Pagar, com a marca da Padaria.
 */
export function PagarPublico({ codigo }: { codigo: string }) {
  // "Concluir" no checkout leva o cliente de volta à tela inicial do sistema.
  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.origin === origemDoCheckout && (e.data as { tipo?: string } | null)?.tipo === 'otimiza-pay:fechar') {
        window.location.assign('/');
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, []);

  return (
    <div className="flex min-h-screen flex-col bg-plane">
      <header className="flex items-center gap-3 border-b border-line bg-surface px-4 py-3">
        <img src="/logo-wheat-icon.png" alt="" className="h-8 w-8 object-contain" />
        <span className="text-[14px] font-bold text-ink">Padaria Ideal</span>
        <span className="ml-auto text-[12px] text-ink-muted">Mensalidade do sistema</span>
      </header>
      <iframe title="Pagamento da mensalidade" src={urlDoCheckout(codigo)} className="w-full flex-1 border-0" style={{ minHeight: 'calc(100vh - 57px)' }} />
    </div>
  );
}
