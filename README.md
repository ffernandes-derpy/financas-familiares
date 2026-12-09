# Finanças da Família

Aplicação web para organização financeira familiar, com acesso compartilhado entre os membros da família.

## Stack inicial
- React + TypeScript + Vite
- Supabase (PostgreSQL, Auth e Row Level Security)
- GitHub para versionamento

## Funcionalidades planejadas
- Receitas, despesas e transferências
- Contas e cartões de crédito
- Faturas, pagamentos parciais e encargos
- Empréstimos, financiamentos e acordos
- Orçamento, relatórios e projeções

## Regra essencial: fatura parcialmente paga
A fatura mantém seu valor original. Pagamentos são registrados separadamente e o saldo em aberto é calculado sem criar uma segunda despesa de consumo. Juros, IOF, multas e encargos são lançamentos separados. Operações de rotativo/parcelamento devem manter vínculo com a fatura de origem para evitar duplicidade.

## Desenvolvimento
1. Copie `.env.example` para `.env.local`.
2. Preencha `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` (chave pública/publishable).
3. Instale dependências com `npm install`.
4. Execute `npm run dev`.

## Banco de dados
A migration inicial está em `supabase/migrations/0001_initial_schema.sql`. Revise e aplique primeiro em ambiente de desenvolvimento pelo SQL Editor do Supabase. Não use a chave `service_role` no frontend.

## Situação
Fundação inicial do MVP. Dados exibidos na interface são demonstrativos até a integração com o projeto Supabase.

## Autenticação e configuração familiar
- O primeiro usuário cria uma conta por e-mail e senha. Se a confirmação de e-mail estiver habilitada no Supabase Auth, deve confirmar o endereço antes de entrar.
- Após entrar, cria o espaço familiar; um trigger registra automaticamente o criador como owner.
- O owner gera um convite vinculado ao e-mail da pessoa convidada. O código expira em 14 dias e só pode ser aceito por uma conta autenticada com o mesmo e-mail.
- O código é compartilhado manualmente nesta versão inicial; o envio automático por e-mail será configurado quando houver um provedor de e-mail transacional.
- A pessoa convidada cria sua própria conta com o e-mail informado e aceita o código no primeiro acesso.
