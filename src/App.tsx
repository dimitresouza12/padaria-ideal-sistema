import { useAuthStore } from '@/store/useAuthStore';
import { LoginScreen } from '@/features/auth/LoginScreen';
import { AppLayout } from '@/components/layout/AppLayout';
import { Toaster } from '@/components/Toaster';
import { cobrancaConfigurada, codigoDoCaminho } from '@/features/cobranca/cobranca';
import { PagarPublico } from '@/features/cobranca/PagarPublico';

/**
 * Router SPA controlado por estado:
 *   - carregando sessão -> tela em branco (evita "piscar" a tela de login
 *     enquanto a sessão do Supabase Auth é revalidada contra o banco);
 *   - sem sessão  -> Tela de Login (acesso inicial obrigatório);
 *   - com sessão  -> Layout principal (sidebar + header + aba ativa por perfil).
 */
export default function App() {
  const autenticado = useAuthStore((s) => s.usuario !== null);
  const carregandoSessao = useAuthStore((s) => s.carregandoSessao);

  // Link de pagamento enviado por WhatsApp: abre sem login. Só existe com a cobrança configurada.
  const codigoPay = cobrancaConfigurada ? codigoDoCaminho(window.location.pathname) : null;
  if (codigoPay) return <PagarPublico codigo={codigoPay} />;

  if (carregandoSessao) return null;

  return (
    <>
      {autenticado ? <AppLayout /> : <LoginScreen />}
      <Toaster />
    </>
  );
}
