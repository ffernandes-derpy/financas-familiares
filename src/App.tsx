import { ArrowDownLeft, ArrowUpRight, CreditCard, Wallet, Landmark, CircleDollarSign } from "lucide-react";
import { isSupabaseConfigured } from "./supabase";

const brl = (value: number) =>
  value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const cards = [
  { label: "Receitas do mês", value: 17900, icon: ArrowDownLeft, tone: "green" },
  { label: "Despesas do mês", value: 8000, icon: ArrowUpRight, tone: "red" },
  { label: "Saldo previsto", value: 9900, icon: Wallet, tone: "blue" },
  { label: "Dívidas em acompanhamento", value: 0, icon: Landmark, tone: "amber" },
];

export default function App() {
  return (
    <main className="shell">
      <header className="topbar">
        <div>
          <span className="eyebrow">PAINEL FAMILIAR</span>
          <h1>Finanças da Família</h1>
          <p>Uma visão compartilhada das finanças da casa.</p>
        </div>
        <span className={isSupabaseConfigured ? "status connected" : "status"}>
          {isSupabaseConfigured ? "Supabase configurado" : "Modo demonstração"}
        </span>
      </header>

      <section className="welcome">
        <div>
          <span className="eyebrow">RESUMO FINANCEIRO</span>
          <h2>Organização começa com clareza.</h2>
          <p>Centralize receitas, despesas, cartões e compromissos financeiros em um só lugar.</p>
        </div>
        <div className="welcome-icon"><CircleDollarSign size={42} /></div>
      </section>

      <section className="metrics" aria-label="Indicadores do mês">
        {cards.map(({ label, value, icon: Icon, tone }) => (
          <article className="metric" key={label}>
            <div className={`metric-icon ${tone}`}><Icon size={20} /></div>
            <span>{label}</span>
            <strong>{brl(value)}</strong>
          </article>
        ))}
      </section>

      <section className="grid">
        <article className="panel">
          <div className="panel-heading">
            <div><span className="eyebrow">CARTÕES</span><h3>Controle de faturas</h3></div>
            <CreditCard />
          </div>
          <div className="invoice-demo">
            <div><span>Fatura demonstrativa</span><strong>{brl(8000)}</strong></div>
            <div><span>Pagamento realizado</span><strong className="positive">{brl(6000)}</strong></div>
            <div className="balance"><span>Saldo em aberto</span><strong>{brl(2000)}</strong></div>
            <span className="partial">Pagamento parcial</span>
          </div>
          <p className="note">Exemplo de funcionamento: a fatura original permanece em R$ 8.000; o pagamento de R$ 6.000 é registrado separadamente e o saldo de R$ 2.000 não gera uma nova compra.</p>
        </article>

        <article className="panel">
          <span className="eyebrow">PRÓXIMAS ETAPAS</span>
          <h3>Construindo sua visão financeira</h3>
          <ul className="roadmap">
            <li><span className="done">1</span><div><strong>Estrutura do aplicativo</strong><small>Frontend e repositório inicial</small></div></li>
            <li><span>2</span><div><strong>Banco de dados Supabase</strong><small>Tabelas, relacionamentos e segurança</small></div></li>
            <li><span>3</span><div><strong>Cadastros e movimentações</strong><small>Receitas, despesas, contas e cartões</small></div></li>
            <li><span>4</span><div><strong>Relatórios e projeções</strong><small>Visão mensal e planejamento de dívidas</small></div></li>
          </ul>
        </article>
      </section>
      <footer>Versão inicial do MVP · Valores exibidos são ilustrativos e não representam lançamentos cadastrados.</footer>
    </main>
  );
}
