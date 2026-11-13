import { useMemo } from 'react';
import { useAuthStore } from '@/store/useAuthStore';
import { useDataStore } from '@/store/useDataStore';
import { alertasAbertos, hojeISO, situacoesDaCarteira } from '@/lib/carteira';

/** Quantidade de tarefas de carteira em aberto para o usuário logado (vendedor = só a dele; gestor = todas). */
export function useQtdAlertasCarteira(): number {
  const usuario = useAuthStore((s) => s.usuario);
  const comercios = useDataStore((s) => s.comercios);
  const vendas = useDataStore((s) => s.vendas);
  const tarefas = useDataStore((s) => s.tarefas);
  return useMemo(() => {
    if (!usuario) return 0;
    const escopo = comercios.filter((c) => c.ativo && (usuario.perfil === 'admin' || c.vendedor_id === usuario.id));
    return alertasAbertos(situacoesDaCarteira(escopo, vendas, hojeISO()), tarefas).length;
  }, [usuario, comercios, vendas, tarefas]);
}
