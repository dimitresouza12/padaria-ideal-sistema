# Plano de ajustes — Rodada 9 (25/11/2026)

Origem: 2 vídeos de WhatsApp do Matheus (tela do computador filmada com o celular), enviados em
25/11/2026 14:56 e 14:57. Os dois são sobre a aba **Metas** → "Cadastrar Nova Meta".
Transcrição local (`mlx_whisper` large-v3-turbo) + análise dos frames.

**Status (25/11/2026):** Passos 1, 2 e 3 implementados em `Metas.tsx` e testados ao vivo no mock
(`api.ts` de volta no Supabase, `git diff` dele vazio; build limpo). Os testes de `rangeParaPeriodicidade` (`src/lib/periodo.test.ts`) ficaram de fora do commit porque dependem do `vitest`, que ainda é trabalho local não commitado da Rodada 8.
Passo 4 implementado em 30/11/2026: `removerMeta` (Supabase e mock) só promove meta de faturamento e
`DashboardAdmin` só usa meta principal de faturamento; testado no mock (remover a principal com uma meta
de ticket médio restante não promove nada; Dashboard abre sem erro). **Correção de dado em produção não
é mais necessária:** em 30/11 a tabela `metas` está vazia (SELECT), o cliente já removeu as duas.
Edição de nome e período de uma meta existente (botão Editar no card) também implementada em 30/11. Pendente: cadastro da meta de dezembro pelo Matheus e integração da Rodada 8 local com o `origin/main`.

## 1. O que o cliente mostrou

### Vídeo 1 (25 s) — não consegue criar meta de ticket médio

> "O ticket médio do Guilherme é de 30 reais, eu queria subir pra 40 e colocar a meta. Mas quando
> eu vou vir aqui, ó, ele dá essa mensagem, 'os valores válidos mais próximos são 0 e 100', não
> entendi. Só que ele não deixa eu cadastrar."

Na tela: Nova Meta → nome "Meta Ticket Médio", métrica Ticket médio, vendedor Guilherme Ribeiro,
Semanal, valor 40 → clica em **Criar Meta** → tooltip do navegador "Insira um valor válido. Os dois
valores válidos mais próximos são 0 e 100." O formulário não envia.

### Vídeo 2 (42 s) — não consegue escolher quando a meta começa

> "Sobre isso aqui, meta de faturamento, não sei porque o período está entre 1 de julho a 31 de
> julho. Se for adicionar aqui eu não consigo colocar o período dessa meta, se vai ser o mês de
> dezembro, o mês de janeiro. Eu consigo colocar que vai ser avaliado um mês, mas eu queria colocar
> de quando começa. E aqui está janeiro calculado automaticamente de julho, não entendi porque
> está só de julho."

Na tela: o card "Meta de Faturamento · 01/07/2026 a 31/07/2026 · Principal · Mensal" e, no modal,
"Janela calculada automaticamente: 27/07/2026 a 02/08/2026" (Semanal) — ou seja, **julho**, em
25/11. Ele troca Periodicidade (Semanal/Mensal) e só o texto de janela muda, sem campo para
escolher o início.

## 2. Causas raiz (confirmadas no código)

Linhas abaixo são do `Metas.tsx` local; no `origin/main` deslocam 1–2 linhas.

| # | Problema | Causa | Onde |
|---|---|---|---|
| A | "0 e 100" ao salvar ticket médio | `<input type="number" min=0 step={100}>` em toda métrica em R$ (`metricaEmReais`). A validação do navegador só aceita múltiplos de 100, então 40 e 4.250 são rejeitados. | `Metas.tsx:185` (form), `:334` (card), `:371` (valor geral), `:473` (por produto), `:580` (por vendedor) |
| B | Janela sempre em julho | `Metas.tsx` importa `HOJE` de `services/mock/mockData`, fixo em `'2026-07-28'`. É o mesmo tipo de erro da Rodada 1 (`HOJE` hardcoded), que sobrou aqui. | `Metas.tsx:9, 71, 72, 88, 168` |
| C | Não escolhe o início do período | Só "Personalizado" tem seletor de datas. Semanal/Mensal/Trimestral sempre ancoram em "hoje" (que por B é 28/07). | `NovaMetaForm`, `rangeParaPeriodicidade(periodicidade, HOJE)` |
| D | (achado extra, ver abaixo) Meta principal errada no Dashboard | `removerMeta` promove "a meta mais recente" a principal sem filtrar por métrica. | `supabaseApi.ts` `removerMeta`; `DashboardAdmin.tsx:28` |

### Achado extra D — consulta somente leitura em produção (25/11/2026)

- A tabela `metas` tem hoje **2 linhas, ambas "Meta de Prospecção" semanal 27/07–02/08**, uma delas
  com `principal = true`. **Não existe mais meta de faturamento**, embora o vídeo (14:56) mostre
  uma "Principal". A hipótese mais provável (não verificada): o cliente removeu a de faturamento
  depois do vídeo e `removerMeta` promoveu a de prospecção.
- Efeito: `DashboardAdmin` usa `metas.find(m => m.principal)` e passa a mostrar "% vs Meta" contra
  uma meta de **2 clientes novos**, não de faturamento em R$. Hoje o KPI está errado.
- `valor_alvo` tem só `CHECK (>= 0)`; **não há** constraint de `data_fim >= data_inicio`.

### Descompasso de repositório (precisa resolver antes de codar)

- O `main` local está **1 commit atrás** do `origin/main`: `ac57c9c` (13/11, "aba Carteira: alertas,
  tarefas, saúde da carteira e prospecção", inclui `supabase/migrations/20261113_carteira.sql`).
  É esse commit que traz a métrica `prospeccao` em produção. O working tree local não o tem.
- O working tree local ainda tem **trabalho não commitado**: Rodada 8 (`clientes.ts`,
  `SinaisCliente.tsx`, `DetalhesCliente.tsx`, edições em `Comercios`, `DashboardAdmin`,
  `DashboardVendedor`, `Perdas`, `periodo.ts`) e o kit de cobrança (`src/features/cobranca/`).
  `DashboardAdmin`, `DashboardVendedor` e `Comercios` também foram alterados pelo `ac57c9c`:
  **risco real de conflito**. O ponto 8 da lista de tarefas abaixo trata disso.
- A migration `20261113_carteira` não aparece em `supabase_migrations.schema_migrations` (o enum
  `metrica_meta` já tem `prospeccao`). Aplicada por fora do registro; só anotar, não mexer.

## 3. Plano de correção

Escopo pequeno: 1 tela (`Metas.tsx`), 1 função da API (`removerMeta`, real e mock), 1 filtro no
Dashboard. **Sem migração de banco.**

### Passo 0 — Preparar a base (antes de qualquer edição)
1. Decidir com o Dimitre como integrar `origin/main` com o working tree sujo (stash, branch ou
   commit da Rodada 8 primeiro). Não fazer `git pull`/`reset` sem ok.
2. Só então editar `Metas.tsx`.

### Passo 1 — Corrigir A (step): resolve o vídeo 1
- Campos em R$ (faturamento e ticket médio, nos 5 pontos): `step="0.01"` (ou `any`) e
  `inputMode="decimal"`. Contagens (visitas, prospecção, novos clientes) continuam `step=1`.
- Formulário de nova meta: tornar o valor **obrigatório e > 0**. Hoje, se vier vazio, a meta é
  criada com `valor_alvo = 0` sem aviso.
- Aceita 40, 4250,50 e afins. Nenhuma mudança de dado.

### Passo 2 — Corrigir B: âncora de data
- Trocar `HOJE` do mock por `hojeISO()` (já existe em `src/lib/periodo.ts`) em `Metas.tsx`.
- Remover o import de `@/services/mock/mockData` desse arquivo (código de produção não deve
  depender do mock).
- Observação, fora do escopo: `hojeISO()`/`toISO()` usam UTC, então depois das 21h (Brasília) o
  "hoje" vira amanhã. Mesma limitação que o `supabaseApi.ts` já documenta. Anotar para uma rodada
  futura; **não** mexer agora.

### Passo 3 — Implementar C: escolher quando a meta começa
Em `NovaMetaForm`, para cada periodicidade um seletor de início, com a janela resultante
mostrada logo abaixo ("Janela: 01/12/2026 a 31/12/2026"), calculada por `rangeParaPeriodicidade`
com a âncora escolhida:

| Periodicidade | Campo | Regra |
|---|---|---|
| Semanal | data (qualquer dia) | semana segunda a domingo que contém a data |
| Mensal | `type="month"` | dia 1 ao último dia do mês escolhido |
| Trimestral | `type="month"` | trimestre civil que contém o mês escolhido |
| Personalizado | data início + data fim | padrão = hoje; **bloquear** fim < início |

- Padrão de cada seletor = mês/semana atual (agora correto pelo Passo 2).
- Meta futura (dezembro, janeiro) fica permitida; é o que o cliente pediu.
- Se `type="month"` renderizar mal em algum navegador do cliente, cair para dois `select`
  (mês + ano). Testar no Chrome dele antes de dar como pronto.
- Opcional, a confirmar com o cliente: permitir **editar o período** de uma meta já criada
  (`atualizarMeta` já aceita `data_inicio`/`data_fim`), para não ter que apagar e recriar.

### Passo 4 — Corrigir D: meta principal só de faturamento
- `removerMeta` (`supabaseApi.ts` e `mockApi`): promover a nova principal **apenas** entre metas
  com `metrica = 'faturamento'`; se não houver nenhuma, não promover nada.
- `DashboardAdmin`: `metaPrincipal = metas.find(m => m.principal && m.metrica === 'faturamento')`,
  como defesa contra dado já errado.
- **Correção de dado em produção** (precisa de ok explícito do Dimitre, não feita):
  `update metas set principal = false where metrica <> 'faturamento';`
  e, quando o Matheus criar a meta de dezembro, marcá-la como principal.
- Sugestão: aviso discreto no card/Dashboard quando a meta principal já terminou ("Meta principal
  encerrada em 31/07"), pois foi essa meta vencida que gerou a dúvida do vídeo 2. A confirmar.

### Passo 5 — Testes e verificação
1. `npm test`: novos casos em `periodo.test.ts` para `rangeParaPeriodicidade`: virada de ano
   (dez→jan), semana começando no domingo, trimestre 4, âncora em mês de 28/29/30/31 dias.
2. Fluxo do projeto: `src/services/api.ts` → `mockApi` temporário, login de teste
   (`roberto`/`admin123`, só mock), testar ao vivo, **reverter `api.ts` e conferir `git diff`
   vazio nele**, `npm run build` limpo.
3. Roteiro de QA (mock): (a) ticket médio R$ 40 para um vendedor, semanal, cria; (b) faturamento
   R$ 4.250,50 cria e edita no card; (c) mensal com início dezembro/2026 mostra 01/12–31/12;
   (d) trimestral e semanal mostram a janela certa; (e) personalizado com fim < início é
   bloqueado; (f) remover a principal de faturamento com uma de prospecção existindo **não** a
   promove; (g) layout no celular (modal de nova meta).
4. Sem migração, não há `apply_migration` nem `generate_typescript_types`.

### Passo 6 — Entrega e registro
- Commit e push **só quando o Dimitre pedir**; deploy via EasyPanel é ação dele.
- Depois: resposta ao Matheus (texto sugerido abaixo), entrada em `Log de Sessões.md` e
  `Histórico de Rodadas.md` (Rodada 9) no vault.

## 4. Decisões / perguntas em aberto

1. **Dimitre:** como integrar o `ac57c9c` com o working tree sujo (Passo 0)?
2. **Dimitre:** autoriza o `update` de dado do Passo 4 (`principal = false` nas metas que não são
   de faturamento)?
3. **Matheus:** confirmar o modelo de início por periodicidade (semanal = qualquer dia da semana;
   mensal/trimestral = escolher o mês) e se quer **editar o período** de uma meta existente.
4. **Matheus:** qual meta de faturamento de dezembro vai cadastrar (valor e se é a principal)?

## 5. Mensagem sugerida ao Matheus (para o Dimitre enviar)

> Achei os dois problemas das metas. 1) O campo de valor só aceitava números de 100 em 100, por
> isso 40 dava erro: já vou liberar qualquer valor. 2) A tela de nova meta estava calculando o
> período a partir de julho em vez de hoje, e não tinha onde escolher quando a meta começa. Vou
> corrigir a data e colocar a escolha do mês (ou da semana) de início, para você já cadastrar
> dezembro e janeiro. Também vi que sobraram só duas metas de prospecção e nenhuma de faturamento,
> e uma delas está aparecendo como meta principal no painel: vou arrumar isso junto. Pode ser?

## Anexo — Evidências

- Vídeos: `VIDEO-2026-11-25-14-56-08.mp4` (25 s) e `VIDEO-2026-11-25-14-57-01.mp4` (42 s), 576x1024,
  tela do notebook filmada de lado. Áudio transcrito acima; frames conferidos por folha de
  contato (1 frame a cada 5 s).
- Banco consultado em 25/11/2026 só com `SELECT` (projeto `audtpilnovrzwszeubkz`): 2 linhas em
  `metas`, 729 vendas (23/07 a 25/11/2026), 3 vendedores ativos, enum `metrica_meta` =
  faturamento, visitas, novos_clientes, ticket_medio, prospeccao.
