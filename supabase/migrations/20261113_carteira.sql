-- Migração "carteira" (2026-11-13) — alertas/tarefas do vendedor e meta de prospecção.
--
-- Pressupostos: existem as funções `is_admin()` e `usuario_atual_id()` (conferido no banco) e
-- `comercios` tem RLS ligada com escrita só para admin. É seguro rodar mais de uma vez.
--
-- Os ids de `comercios` e `usuarios` são `text` neste banco (não uuid); a tabela `tarefas`
-- copia o tipo real das colunas para não depender de suposição.

-- 1) Nova métrica de meta: Prospecção ------------------------------------------------
ALTER TYPE public.metrica_meta ADD VALUE IF NOT EXISTS 'prospeccao';

-- 2) Data de cadastro do cliente (base da meta de Prospecção) -------------------------
-- Clientes que já existem ficam com data NULL de propósito: não contam como "prospectados
-- no período". O default vale só para cadastros novos (fuso de Fortaleza, não UTC).
ALTER TABLE public.comercios ADD COLUMN IF NOT EXISTS data_cadastro date;
ALTER TABLE public.comercios
  ALTER COLUMN data_cadastro SET DEFAULT ((now() AT TIME ZONE 'America/Sao_Paulo')::date);

-- 3) Vendedor pode cadastrar cliente prospectado (somente para a própria carteira) -----
DROP POLICY IF EXISTS comercios_vendedor_insere ON public.comercios;
CREATE POLICY comercios_vendedor_insere ON public.comercios
  FOR INSERT TO authenticated
  WITH CHECK (vendedor_id = public.usuario_atual_id() AND ativo = true);

-- 4) Tarefas de carteira concluídas ---------------------------------------------------
DO $$ BEGIN
  CREATE TYPE public.tipo_alerta_carteira AS ENUM ('inativo', 'atrasado', 'queda');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
DECLARE
  tipo_comercio text;
  tipo_usuario  text;
BEGIN
  SELECT format_type(a.atttypid, a.atttypmod) INTO tipo_comercio
    FROM pg_attribute a WHERE a.attrelid = 'public.comercios'::regclass AND a.attname = 'id';
  SELECT format_type(a.atttypid, a.atttypmod) INTO tipo_usuario
    FROM pg_attribute a WHERE a.attrelid = 'public.usuarios'::regclass AND a.attname = 'id';

  EXECUTE format($t$
    CREATE TABLE IF NOT EXISTS public.tarefas (
      id           text PRIMARY KEY DEFAULT gen_random_uuid()::text,
      comercio_id  %s NOT NULL REFERENCES public.comercios(id) ON DELETE CASCADE,
      vendedor_id  %s NOT NULL REFERENCES public.usuarios(id),
      tipo         public.tipo_alerta_carteira NOT NULL,
      -- Última compra do cliente quando a tarefa foi concluída. Se ele comprar de novo a
      -- referência muda e o alerta antigo some; se parar outra vez, nasce um alerta novo.
      ref_compra   date,
      anotacao     text,
      concluida_em timestamptz NOT NULL DEFAULT now()
    )$t$, tipo_comercio, tipo_usuario);
END $$;

CREATE INDEX IF NOT EXISTS tarefas_comercio_idx ON public.tarefas (comercio_id, tipo, ref_compra);

ALTER TABLE public.tarefas ENABLE ROW LEVEL SECURITY;

-- Gestor vê e grava tudo; vendedor vê e grava só as tarefas que ele mesmo concluiu.
DROP POLICY IF EXISTS tarefas_leitura ON public.tarefas;
CREATE POLICY tarefas_leitura ON public.tarefas
  FOR SELECT TO authenticated
  USING (public.is_admin() OR vendedor_id = public.usuario_atual_id());

DROP POLICY IF EXISTS tarefas_insere ON public.tarefas;
CREATE POLICY tarefas_insere ON public.tarefas
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin() OR vendedor_id = public.usuario_atual_id());
