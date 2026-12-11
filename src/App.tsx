import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { ArrowDownLeft, ArrowRight, ArrowUpRight, CalendarDays, CheckCircle2, CreditCard, HeartHandshake, LogOut, ReceiptText, ShieldCheck, TrendingDown, TrendingUp, Wallet, AlertCircle, PiggyBank } from "lucide-react";
import { isSupabaseConfigured, supabase } from "./supabase";

type Family = { id: string; name: string };
type Membership = { family_id: string; role: "owner" | "member" };
type Transaction = { id: string; kind: "income" | "expense" | "transfer"; description: string; amount: number | string; occurred_on: string; category_id: string | null; account_id?: string | null };
type Debt = { id: string; creditor: string; description: string; current_balance: number | string | null; monthly_amount: number | string | null; active: boolean };
type Invoice = { id: string; credit_card_id: string; original_amount: number | string; due_on: string; reference_month: string };
type Category = { id: string; name: string; kind: string; color?: string | null };
type Account = { id: string; name: string; account_type: string; institution: string | null; opening_balance: number | string; active: boolean };
type Card = { id: string; name: string; issuer: string | null };

const money = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dateBR = (v: string) => new Date(v + "T12:00:00").toLocaleDateString("pt-BR");
const monthLabel = (v: Date) => v.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
const monthStart = (v: Date) => new Date(v.getFullYear(), v.getMonth(), 1);
const isoDate = (v: Date) => v.getFullYear() + "-" + String(v.getMonth()+1).padStart(2,"0") + "-" + String(v.getDate()).padStart(2,"0");

export default function App() {
  const client = supabase;
  const [session, setSession] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [family, setFamily] = useState<Family | null>(null);
  const [role, setRole] = useState<"owner" | "member" | null>(null);
  const [familyName, setFamilyName] = useState("Família Fernandes");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteToken, setInviteToken] = useState("");
  const [acceptToken, setAcceptToken] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [dashboardLoading, setDashboardLoading] = useState(false);
  const [dashboardError, setDashboardError] = useState("");
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [debts, setDebts] = useState<Debt[]>([]);
  const [invoices, setInvoices] = useState<Array<Invoice & { cardName: string; outstanding: number }>>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [selectedMonth, setSelectedMonth] = useState(() => monthStart(new Date()));
  const [activeView, setActiveView] = useState<"overview" | "transactions" | "accounts" | "categories">("overview");
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [editingSettingId, setEditingSettingId] = useState<string | null>(null);
  const [showSettingForm, setShowSettingForm] = useState(false);
  const [settingName, setSettingName] = useState("");
  const [settingKind, setSettingKind] = useState<"income" | "expense">("expense");
  const [accountType, setAccountType] = useState("checking");
  const [accountInstitution, setAccountInstitution] = useState("");
  const [accountBalance, setAccountBalance] = useState("0");
  const [transactionAccount, setTransactionAccount] = useState("");
  const [showTransactionForm, setShowTransactionForm] = useState(false);
  const [editingTransactionId, setEditingTransactionId] = useState<string | null>(null);
  const [transactionKind, setTransactionKind] = useState<"income" | "expense">("expense");
  const [transactionDescription, setTransactionDescription] = useState("");
  const [transactionAmount, setTransactionAmount] = useState("");
  const [transactionDate, setTransactionDate] = useState(isoDate(new Date()));
  const [transactionCategory, setTransactionCategory] = useState("");
  const [transactionNotes, setTransactionNotes] = useState("");
  const [transactionFilter, setTransactionFilter] = useState<"all" | "income" | "expense">("all");
  const [transactionSearch, setTransactionSearch] = useState("");

  useEffect(() => {
    if (!client) { setLoading(false); return; }
    let alive = true;
    client.auth.getSession().then(({ data }) => { if (alive) { setSession(data.session); setLoading(false); } });
    const { data: listener } = client.auth.onAuthStateChange((_event, nextSession) => { setSession(nextSession); setMessage(""); setError(""); });
    return () => { alive = false; listener.subscription.unsubscribe(); };
  }, []);

  useEffect(() => {
    if (!client || !session?.user) { setFamily(null); setRole(null); return; }
    let alive = true;
    const loadFamily = async () => {
      setLoading(true);
      const { data: memberships, error: membershipError } = await client.from("family_members").select("family_id,role").eq("user_id", session.user.id);
      if (!alive) return;
      if (membershipError) { setError(membershipError.message); setLoading(false); return; }
      const member = (memberships ?? [])[0] as Membership | undefined;
      if (!member) { setFamily(null); setRole(null); setLoading(false); return; }
      const { data: familyData, error: familyError } = await client.from("families").select("id,name").eq("id", member.family_id).maybeSingle();
      if (!alive) return;
      if (familyError) setError(familyError.message);
      setFamily(familyData as Family | null); setRole(member.role); setLoading(false);
    };
    void loadFamily();
    return () => { alive = false; };
  }, [session?.user?.id]);

  useEffect(() => {
    if (!client || !family?.id) return;
    let alive = true;
    const loadDashboard = async () => {
      setDashboardLoading(true); setDashboardError("");
      const today = new Date();
      const from = new Date(selectedMonth.getFullYear(), selectedMonth.getMonth()-5, 1);
      const until = new Date(selectedMonth.getFullYear(), selectedMonth.getMonth()+1, 1);
      const results = await Promise.all([
        client.from("transactions").select("id,kind,description,amount,occurred_on,category_id,account_id,notes").eq("family_id",family.id).gte("occurred_on",isoDate(from)).lt("occurred_on",isoDate(until)).order("occurred_on",{ascending:false}),
        client.from("debts").select("id,creditor,description,current_balance,monthly_amount,active").eq("family_id",family.id).eq("active",true),
        client.from("credit_card_invoices").select("id,credit_card_id,original_amount,due_on,reference_month").eq("family_id",family.id).order("due_on",{ascending:true}),
        client.from("categories").select("id,name,kind").eq("family_id",family.id),
        client.from("credit_cards").select("id,name,issuer").eq("family_id",family.id),
        client.from("accounts").select("id,name,account_type,institution,opening_balance,active").eq("family_id",family.id).order("name")
      ]);
      if (!alive) return;
      const failed = results.find((r) => r.error);
      if (failed?.error) { setDashboardError(failed.error.message); setDashboardLoading(false); return; }
      const txs = (results[0].data ?? []) as Transaction[];
      const invoiceRows = (results[2].data ?? []) as Invoice[];
      const invoiceIds = invoiceRows.map((i) => i.id);
      let charges: Array<{invoice_id:string;amount:number|string}> = [];
      let payments: Array<{invoice_id:string;amount:number|string}> = [];
      if (invoiceIds.length) {
        const [chargeResult,paymentResult] = await Promise.all([
          client.from("invoice_charges").select("invoice_id,amount").in("invoice_id",invoiceIds),
          client.from("credit_card_invoice_payments").select("invoice_id,amount").in("invoice_id",invoiceIds)
        ]);
        if (!alive) return;
        if (chargeResult.error || paymentResult.error) { setDashboardError(chargeResult.error?.message || paymentResult.error?.message || "Falha ao calcular faturas."); setDashboardLoading(false); return; }
        charges = chargeResult.data ?? []; payments = paymentResult.data ?? [];
      }
      const cards = (results[4].data ?? []) as Card[];
      const cardMap = new Map(cards.map((c) => [c.id,c.name]));
      const chargeMap = new Map<string,number>(); const paymentMap = new Map<string,number>();
      charges.forEach((r) => chargeMap.set(r.invoice_id,(chargeMap.get(r.invoice_id)??0)+Number(r.amount)));
      payments.forEach((r) => paymentMap.set(r.invoice_id,(paymentMap.get(r.invoice_id)??0)+Number(r.amount)));
      setTransactions(txs);
      setDebts((results[1].data ?? []) as Debt[]);
      setInvoices(invoiceRows.map((i) => ({...i,cardName:cardMap.get(i.credit_card_id)??"Cartão",outstanding:Math.max(0,Number(i.original_amount)+(chargeMap.get(i.id)??0)-(paymentMap.get(i.id)??0))})).filter((i) => i.outstanding>0));
      setCategories((results[3].data ?? []) as Category[]);
      setAccounts((results[5].data ?? []) as Account[]);
      setDashboardLoading(false);
    };
    void loadDashboard();
    return () => { alive = false; };
  }, [client,family?.id,selectedMonth]);

  const monthTransactions = useMemo(() => transactions.filter((t) => t.occurred_on>=isoDate(selectedMonth) && t.occurred_on<isoDate(new Date(selectedMonth.getFullYear(),selectedMonth.getMonth()+1,1))),[transactions,selectedMonth]);
  const income = monthTransactions.filter((t)=>t.kind==="income").reduce((s,t)=>s+Number(t.amount),0);
  const expenses = monthTransactions.filter((t)=>t.kind==="expense").reduce((s,t)=>s+Number(t.amount),0);
  const balance = income-expenses;
  const debtBalance = debts.reduce((s,d)=>s+Number(d.current_balance??0),0);
  const monthlyDebtPayments = debts.reduce((s,d)=>s+Number(d.monthly_amount??0),0);
  const outstandingInvoices = invoices.reduce((s,i)=>s+i.outstanding,0);
  const categoryMap = new Map(categories.map((c)=>[c.id,c.name]));
  const recentTransactions = [...transactions].sort((a,b)=>b.occurred_on.localeCompare(a.occurred_on)).slice(0,7);
  const chartMonths = Array.from({length:6},(_,i)=>new Date(selectedMonth.getFullYear(),selectedMonth.getMonth()-5+i,1));
  const chartValues = chartMonths.flatMap((m)=>{const start=isoDate(m);const end=isoDate(new Date(m.getFullYear(),m.getMonth()+1,1));const rows=transactions.filter((t)=>t.occurred_on>=start&&t.occurred_on<end);return [rows.filter((t)=>t.kind==="income").reduce((s,t)=>s+Number(t.amount),0),rows.filter((t)=>t.kind==="expense").reduce((s,t)=>s+Number(t.amount),0)];});
  const maxChart = Math.max(1,...chartValues);
  const moduleTransactions = useMemo(() => transactions
    .filter((t) => t.occurred_on >= isoDate(selectedMonth) && t.occurred_on < isoDate(new Date(selectedMonth.getFullYear(), selectedMonth.getMonth()+1, 1)))
    .filter((t) => transactionFilter === "all" || t.kind === transactionFilter)
    .filter((t) => !transactionSearch.trim() || t.description.toLocaleLowerCase("pt-BR").includes(transactionSearch.trim().toLocaleLowerCase("pt-BR")))
    .sort((a,b) => b.occurred_on.localeCompare(a.occurred_on)), [transactions, selectedMonth, transactionFilter, transactionSearch]);

  const resetTransactionForm = () => {
    setShowTransactionForm(false); setEditingTransactionId(null); setTransactionKind("expense");
    setTransactionDescription(""); setTransactionAmount(""); setTransactionDate(isoDate(new Date()));
    setTransactionCategory(""); setTransactionNotes(""); setTransactionAccount("");
  };
  const openNewTransaction = () => { resetTransactionForm(); setShowTransactionForm(true); };
  const openEditTransaction = (t: Transaction & { notes?: string | null }) => {
    setEditingTransactionId(t.id); setTransactionKind(t.kind === "income" ? "income" : "expense");
    setTransactionDescription(t.description); setTransactionAmount(String(t.amount));
    setTransactionDate(t.occurred_on); setTransactionCategory(t.category_id ?? ""); setTransactionAccount((t as any).account_id ?? "");
    setTransactionNotes(t.notes ?? ""); setShowTransactionForm(true);
  };
  const refreshTransactions = async () => {
    if (!client || !family?.id) return;
    const from = new Date(selectedMonth.getFullYear(), selectedMonth.getMonth()-5, 1);
    const until = new Date(selectedMonth.getFullYear(), selectedMonth.getMonth()+1, 1);
    const { data, error: refreshError } = await client.from("transactions")
      .select("id,kind,description,amount,occurred_on,category_id,notes")
      .eq("family_id", family.id).gte("occurred_on", isoDate(from)).lt("occurred_on", isoDate(until))
      .order("occurred_on", { ascending: false });
    if (refreshError) throw refreshError;
    setTransactions((data ?? []) as Transaction[]);
  };
  const saveTransaction = async (event: FormEvent) => {
    event.preventDefault();
    if (!client || !family?.id) return;
    const amount = Number(transactionAmount.replace(",", "."));
    if (!transactionDescription.trim() || !Number.isFinite(amount) || amount <= 0 || !transactionDate) {
      setError("Informe descrição, valor maior que zero e data válida."); return;
    }
    setBusy(true); setError(""); setMessage("");
    const payload = {
      family_id: family.id, kind: transactionKind, description: transactionDescription.trim(),
      amount, occurred_on: transactionDate, category_id: transactionCategory || null, account_id: transactionAccount || null,
      notes: transactionNotes.trim() || null, created_by: session.user.id
    };
    const result = editingTransactionId
      ? await client.from("transactions").update(payload).eq("id", editingTransactionId).eq("family_id", family.id)
      : await client.from("transactions").insert(payload);
    if (result.error) setError(result.error.message);
    else {
      try { await refreshTransactions(); setMessage(editingTransactionId ? "Lançamento atualizado." : "Lançamento cadastrado."); resetTransactionForm(); }
      catch (e) { setError(e instanceof Error ? e.message : "Lançamento salvo, mas não foi possível atualizar a lista."); }
    }
    setBusy(false);
  };
  const removeTransaction = async (id: string) => {
    if (!client || !family?.id || !window.confirm("Deseja excluir este lançamento? Esta ação não pode ser desfeita.")) return;
    setBusy(true); setError(""); setMessage("");
    const { error: deleteError } = await client.from("transactions").delete().eq("id", id).eq("family_id", family.id);
    if (deleteError) setError(deleteError.message);
    else { try { await refreshTransactions(); setMessage("Lançamento excluído."); } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível atualizar a lista."); } }
    setBusy(false);
  };

  const resetSettingForm = () => { setShowSettingForm(false); setEditingSettingId(null); setSettingName(""); setSettingKind("expense"); setAccountType("checking"); setAccountInstitution(""); setAccountBalance("0"); };
  const refreshSettings = async () => {
    if (!client || !family?.id) return;
    const [cats, accts] = await Promise.all([
      client.from("categories").select("id,name,kind,color").eq("family_id",family.id).order("name"),
      client.from("accounts").select("id,name,account_type,institution,opening_balance,active").eq("family_id",family.id).order("name")
    ]);
    if (cats.error) throw cats.error; if (accts.error) throw accts.error;
    setCategories((cats.data ?? []) as Category[]); setAccounts((accts.data ?? []) as Account[]);
  };
  const saveCategory = async (event: FormEvent) => {
    event.preventDefault(); if (!client || !family?.id) return;
    setBusy(true); setError(""); setMessage("");
    const result = editingSettingId
      ? await client.from("categories").update({name:settingName.trim(),kind:settingKind}).eq("id",editingSettingId).eq("family_id",family.id)
      : await client.from("categories").insert({family_id:family.id,name:settingName.trim(),kind:settingKind});
    if (result.error) setError(result.error.message);
    else { await refreshSettings(); setMessage(editingSettingId?"Categoria atualizada.":"Categoria cadastrada."); resetSettingForm(); }
    setBusy(false);
  };
  const saveAccount = async (event: FormEvent) => {
    event.preventDefault(); if (!client || !family?.id) return;
    const opening = Number(accountBalance.replace(",","."));
    if (!Number.isFinite(opening)) { setError("Informe um saldo inicial válido."); return; }
    setBusy(true); setError(""); setMessage("");
    const payload = {name:settingName.trim(),account_type:accountType,institution:accountInstitution.trim()||null,opening_balance:opening};
    const result = editingSettingId
      ? await client.from("accounts").update(payload).eq("id",editingSettingId).eq("family_id",family.id)
      : await client.from("accounts").insert({family_id:family.id,...payload});
    if (result.error) setError(result.error.message);
    else { await refreshSettings(); setMessage(editingSettingId?"Conta atualizada.":"Conta cadastrada."); resetSettingForm(); }
    setBusy(false);
  };
  const editCategory = (item: Category) => { setShowSettingForm(true); setEditingSettingId(item.id); setSettingName(item.name); setSettingKind(item.kind as "income"|"expense"); };
  const editAccount = (item: Account) => { setShowSettingForm(true); setEditingSettingId(item.id); setSettingName(item.name); setAccountType(item.account_type); setAccountInstitution(item.institution??""); setAccountBalance(String(item.opening_balance)); };
  const deleteCategory = async (id: string) => {
    if (!client || !family?.id || !window.confirm("Excluir esta categoria? Lançamentos já registrados não serão apagados.")) return;
    setBusy(true); setError(""); setMessage("");
    const {count,error:checkError}=await client.from("transactions").select("id",{count:"exact",head:true}).eq("family_id",family.id).eq("category_id",id);
    if(checkError){setError(checkError.message);setBusy(false);return;}
    if((count??0)>0){setError("Esta categoria já está vinculada a lançamentos. Edite o nome ou mantenha-a para preservar o histórico.");setBusy(false);return;}
    const {error:deleteError}=await client.from("categories").delete().eq("id",id).eq("family_id",family.id);
    if(deleteError)setError(deleteError.message);else{await refreshSettings();setMessage("Categoria excluída.");}
    setBusy(false);
  };
  const toggleAccount = async (item: Account) => {
    if(!client||!family?.id)return;
    setBusy(true);setError("");setMessage("");
    const {error:toggleError}=await client.from("accounts").update({active:!item.active}).eq("id",item.id).eq("family_id",family.id);
    if(toggleError)setError(toggleError.message);else{await refreshSettings();setMessage(item.active?"Conta arquivada.":"Conta reativada.");}
    setBusy(false);
  };

  const handleAuth = async (event: FormEvent) => {
    event.preventDefault(); if (!client) return; setBusy(true); setError(""); setMessage("");
    try {
      if (mode==="signup") {
        const {data,error:authError}=await client.auth.signUp({email:email.trim(),password,options:{data:{full_name:fullName.trim()},emailRedirectTo:window.location.origin}});
        if(authError) throw authError;
        if(!data.session) setMessage("Cadastro recebido. Confirme seu e-mail pelo link enviado para entrar no aplicativo.");
        else setMessage("Conta criada. Agora vamos configurar a família.");
      } else { const {error:authError}=await client.auth.signInWithPassword({email:email.trim(),password}); if(authError) throw authError; }
    } catch(e) { setError(e instanceof Error?e.message:"Não foi possível autenticar."); } finally { setBusy(false); }
  };
  const createFamily = async (event: FormEvent) => {
    event.preventDefault(); if(!client||!session?.user)return; setBusy(true);setError("");
    const {error:createError}=await client.from("families").insert({name:familyName.trim()});
    if(createError)setError(createError.message);else{
      setMessage("Família criada. Seu usuário foi registrado como administrador.");
      const {data:memberships}=await client.from("family_members").select("family_id,role").eq("user_id",session.user.id);
      const member=memberships?.[0] as Membership|undefined;
      if(member){const {data}=await client.from("families").select("id,name").eq("id",member.family_id).maybeSingle();setFamily(data as Family|null);setRole(member.role);}
    }setBusy(false);
  };
  const createInvite = async (event: FormEvent) => {
    event.preventDefault();if(!client)return;setBusy(true);setError("");setMessage("");
    const {data,error:inviteError}=await client.rpc("create_family_invitation",{invited_email:inviteEmail.trim()});
    if(inviteError)setError(inviteError.message);else{setInviteToken(data as string);setMessage("Convite criado. Compartilhe o código com a pessoa convidada.");}setBusy(false);
  };
  const acceptInvite = async (event: FormEvent) => {
    event.preventDefault();if(!client)return;setBusy(true);setError("");setMessage("");
    const {data,error:acceptError}=await client.rpc("accept_family_invitation",{invitation_token:acceptToken.trim()});
    if(acceptError)setError(acceptError.message);else{
      const joined=(data as {family_id:string;family_name:string}[]|null)?.[0];setMessage(joined?"Você entrou na família "+joined.family_name+".":"Convite aceito.");
      const {data:memberships}=await client.from("family_members").select("family_id,role").eq("user_id",session.user.id);
      const member=memberships?.[0] as Membership|undefined;
      if(member){const {data:familyData}=await client.from("families").select("id,name").eq("id",member.family_id).maybeSingle();setFamily(familyData as Family|null);setRole(member.role);}
    }setBusy(false);
  };

  if(!isSupabaseConfigured||!client)return <main className="auth-shell"><section className="auth-card"><Wallet size={30}/><h1>Finanças da Família</h1><p>Configure as variáveis do Supabase para ativar o aplicativo.</p></section></main>;
  if(loading)return <main className="auth-shell"><section className="auth-card"><div className="spinner"/><p>Carregando seu acesso...</p></section></main>;
  if(!session)return <main className="auth-shell"><section className="auth-card"><div className="brand-mark"><Wallet size={25}/></div><span className="eyebrow">ORGANIZAÇÃO FINANCEIRA FAMILIAR</span><h1>{mode==="signin"?"Bem-vindo de volta":"Crie seu acesso"}</h1><p className="muted">Um espaço privado e compartilhado para organizar as finanças da família.</p><form onSubmit={handleAuth} className="form-stack">{mode==="signup"&&<label>Seu nome<input value={fullName} onChange={e=>setFullName(e.target.value)} required placeholder="Nome completo"/></label>}<label>E-mail<input type="email" value={email} onChange={e=>setEmail(e.target.value)} required autoComplete="email" placeholder="voce@exemplo.com"/></label><label>Senha<input type="password" value={password} onChange={e=>setPassword(e.target.value)} required minLength={8} autoComplete={mode==="signin"?"current-password":"new-password"} placeholder="Mínimo de 8 caracteres"/></label><button className="primary-button" disabled={busy}>{busy?"Aguarde...":mode==="signin"?"Entrar":"Criar conta"}<ArrowRight size={17}/></button></form><button className="text-button" onClick={()=>{setMode(mode==="signin"?"signup":"signin");setError("");setMessage("");}}>{mode==="signin"?"Ainda não tem acesso? Criar conta":"Já tem uma conta? Entrar"}</button>{message&&<p className="notice success">{message}</p>}{error&&<p className="notice error">{error}</p>}<div className="secure-note"><ShieldCheck size={15}/> Acesso protegido pelo Supabase Auth e políticas de segurança.</div></section></main>;

  if(!family)return <main className="auth-shell"><section className="workspace-card"><header className="workspace-header"><div className="brand-mark"><Wallet size={25}/></div><div className="workspace-user"><strong>{session.user.user_metadata?.full_name||session.user.email}</strong><span>{session.user.email}</span></div><button className="icon-button" title="Sair" onClick={()=>client.auth.signOut()}><LogOut size={18}/></button></header><span className="eyebrow">PRIMEIRO ACESSO</span><h1>Vamos configurar sua família.</h1><p className="muted">Crie o espaço compartilhado ou informe o código de convite recebido.</p><form onSubmit={createFamily} className="form-stack"><label>Nome da família<input value={familyName} onChange={e=>setFamilyName(e.target.value)} required maxLength={80}/></label><button className="primary-button" disabled={busy}>Criar espaço familiar<ArrowRight size={17}/></button></form><div className="invite-divider"><span>OU</span></div><h3>Já recebeu um convite?</h3><form onSubmit={acceptInvite} className="form-stack"><label>Código do convite<input value={acceptToken} onChange={e=>setAcceptToken(e.target.value)} required placeholder="Cole o código recebido"/></label><button className="secondary-button" disabled={busy}>Aceitar convite</button></form>{message&&<p className="notice success">{message}</p>}{error&&<p className="notice error">{error}</p>}</section></main>;

  return <main className="dashboard-shell">
    <aside className="sidebar"><div className="sidebar-brand"><div className="brand-mark"><Wallet size={23}/></div><div><strong>Finanças</strong><span>DA FAMÍLIA</span></div></div><div className="sidebar-family"><span>ESPAÇO FAMILIAR</span><strong>{family.name}</strong><small><CheckCircle2 size={13}/> Compartilhado</small></div><nav className="side-nav"><div className={"nav-item "+(activeView==="overview"?"active":"")} role="button" tabIndex={0} onClick={()=>setActiveView("overview")}><Wallet size={17}/> Visão geral</div><div className={"nav-item "+(activeView==="transactions"?"active":"")} role="button" tabIndex={0} onClick={()=>setActiveView("transactions")}><ArrowDownLeft size={17}/> Receitas e despesas</div><div className={"nav-item "+(activeView==="accounts"?"active":"")} role="button" tabIndex={0} onClick={()=>{setActiveView("accounts");resetSettingForm();}}><Wallet size={17}/> Contas bancárias</div><div className={"nav-item "+(activeView==="categories"?"active":"")} role="button" tabIndex={0} onClick={()=>{setActiveView("categories");resetSettingForm();}}><ReceiptText size={17}/> Categorias</div><div className="nav-item disabled"><CreditCard size={17}/> Cartões e faturas <span>Em breve</span></div><div className="nav-item disabled"><ReceiptText size={17}/> Dívidas e acordos <span>Em breve</span></div><div className="nav-item disabled"><PiggyBank size={17}/> Orçamento <span>Em breve</span></div></nav><div className="sidebar-bottom"><div className="privacy-note"><ShieldCheck size={16}/><span>Seus dados são privados e visíveis apenas aos membros da família.</span></div><button className="logout-button" onClick={()=>client.auth.signOut()}><LogOut size={16}/> Sair da conta</button></div></aside>
    <section className="dashboard-main"><header className="dashboard-topbar"><div><span className="eyebrow">PAINEL FINANCEIRO</span><h1>Visão geral</h1></div><div className="top-user"><div className="avatar">{(session.user.user_metadata?.full_name||session.user.email||"F").slice(0,1).toUpperCase()}</div><div><strong>{session.user.user_metadata?.full_name||"Membro da família"}</strong><span>{session.user.email}</span></div><button className="icon-button" title="Sair" onClick={()=>client.auth.signOut()}><LogOut size={17}/></button></div></header>
      <div className="dashboard-content"><div className="welcome-row"><div><h2>Olá, {(session.user.user_metadata?.full_name||"bem-vindo").split(" ")[0]} 👋</h2><p>Acompanhe a saúde financeira da família em um só lugar.</p></div><div className="month-select"><CalendarDays size={16}/><input aria-label="Mês de referência" type="month" value={selectedMonth.getFullYear()+"-"+String(selectedMonth.getMonth()+1).padStart(2,"0")} onChange={(e)=>{const parts=e.target.value.split("-").map(Number);if(parts[0]&&parts[1])setSelectedMonth(new Date(parts[0],parts[1]-1,1));}}/></div></div>
      {activeView === "accounts" || activeView === "categories" ? <section className="transactions-module">
        <div className="module-heading"><div><h2>{activeView==="accounts"?"Contas bancárias":"Categorias"}</h2><p>{activeView==="accounts"?"Cadastre as contas e carteiras usadas pela família.":"Organize receitas e despesas por categorias."}</p></div><button className="primary-button module-add" onClick={()=>{resetSettingForm();setShowSettingForm(true);}}><span>+</span> Novo {activeView==="accounts"?"cadastro":"categoria"}</button></div>
        {message && <p className="notice success">{message}</p>}{error && <p className="notice error">{error}</p>}
        {showSettingForm && <form className="panel transaction-form" onSubmit={activeView==="accounts"?saveAccount:saveCategory}>
          <div className="panel-heading"><div><h3>{editingSettingId?"Editar":"Novo"} {activeView==="accounts"?"conta":"categoria"}</h3><p>Informações compartilhadas com os membros da família.</p></div><button type="button" className="icon-button" onClick={resetSettingForm} aria-label="Fechar">×</button></div>
          <div className="transaction-form-grid">
            <label>Nome<input value={settingName} onChange={e=>setSettingName(e.target.value)} required maxLength={80} placeholder={activeView==="accounts"?"Ex.: Conta corrente principal":"Ex.: Moradia, Salário..."}/></label>
            {activeView==="accounts" ? <><label>Tipo de conta<select value={accountType} onChange={e=>setAccountType(e.target.value)}><option value="checking">Conta corrente</option><option value="savings">Poupança</option><option value="cash">Dinheiro / carteira</option><option value="investment">Investimento</option><option value="other">Outra</option></select></label><label>Banco ou instituição<input value={accountInstitution} onChange={e=>setAccountInstitution(e.target.value)} maxLength={100} placeholder="Opcional"/></label><label>Saldo inicial (R$)<input type="number" step="0.01" value={accountBalance} onChange={e=>setAccountBalance(e.target.value)} required/></label></> : <label>Tipo<select value={settingKind} onChange={e=>setSettingKind(e.target.value as "income"|"expense")}><option value="expense">Despesa</option><option value="income">Receita</option></select></label>}
          </div>
          {activeView==="accounts" && <p className="form-hint">O saldo inicial é apenas um ponto de partida informativo; não cria lançamento automático.</p>}
          <div className="form-actions"><button type="button" className="secondary-button" onClick={resetSettingForm}>Cancelar</button><button className="primary-button" disabled={busy||!settingName.trim()}>{busy?"Salvando...":"Salvar"}</button></div>
        </form>}
        <div className="panel module-list"><div className="panel-heading"><div><h3>{activeView==="accounts"?"Contas cadastradas":"Categorias cadastradas"}</h3><p>{activeView==="accounts"?accounts.length+" conta(s)":" "+categories.length+" categoria(s)"}</p></div></div>
          {activeView==="accounts" ? (accounts.length ? accounts.map(a=><div className="setting-row" key={a.id}><div><strong>{a.name}</strong><span>{({checking:"Conta corrente",savings:"Poupança",cash:"Dinheiro / carteira",investment:"Investimento",other:"Outra"} as Record<string,string>)[a.account_type]||a.account_type}{a.institution?" · "+a.institution:""} · Saldo inicial: {money(Number(a.opening_balance))}</span></div><div className="row-actions"><button type="button" onClick={()=>editAccount(a)} disabled={busy}>Editar</button><button type="button" onClick={()=>toggleAccount(a)} disabled={busy}>{a.active?"Arquivar":"Reativar"}</button></div></div>) : <div className="empty-state"><strong>Nenhuma conta cadastrada</strong><p>Adicione contas bancárias, poupanças ou carteiras para associar aos lançamentos.</p></div>) : (categories.length ? categories.map(cat=><div className="setting-row" key={cat.id}><div><strong>{cat.name}</strong><span>{cat.kind==="income"?"Receita":"Despesa"}</span></div><div className="row-actions"><button type="button" onClick={()=>editCategory(cat)} disabled={busy}>Editar</button><button type="button" className="danger-action" onClick={()=>deleteCategory(cat.id)} disabled={busy}>Excluir</button></div></div>) : <div className="empty-state"><strong>Nenhuma categoria cadastrada</strong><p>Crie categorias para classificar receitas e despesas da família.</p></div>)}
        </div>
      </section> : activeView === "transactions" ? <section className="transactions-module">
        <div className="module-heading"><div><h2>Receitas e despesas</h2><p>Registre e acompanhe as movimentações da família.</p></div><button className="primary-button module-add" onClick={openNewTransaction}><span>+</span> Novo lançamento</button></div>
        {message && <p className="notice success">{message}</p>}{error && <p className="notice error">{error}</p>}
        {showTransactionForm && <form className="panel transaction-form" onSubmit={saveTransaction}>
          <div className="panel-heading"><div><h3>{editingTransactionId ? "Editar lançamento" : "Novo lançamento"}</h3><p>Os dados serão compartilhados com os membros da família.</p></div><button type="button" className="icon-button" onClick={resetTransactionForm} aria-label="Fechar">×</button></div>
          <div className="transaction-form-grid">
            <label>Tipo<select value={transactionKind} onChange={e=>{setTransactionKind(e.target.value as "income"|"expense");setTransactionCategory("");}}><option value="expense">Despesa</option><option value="income">Receita</option></select></label>
            <label>Descrição<input value={transactionDescription} onChange={e=>setTransactionDescription(e.target.value)} required maxLength={140} placeholder="Ex.: Supermercado, salário..."/></label>
            <label>Valor (R$)<input type="number" min="0.01" step="0.01" value={transactionAmount} onChange={e=>setTransactionAmount(e.target.value)} required placeholder="0,00"/></label>
            <label>Data<input type="date" value={transactionDate} onChange={e=>setTransactionDate(e.target.value)} required/></label>
            <label>Categoria<select value={transactionCategory} onChange={e=>setTransactionCategory(e.target.value)}><option value="">Sem categoria</option>{categories.filter(c=>c.kind===transactionKind).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
            <label>Conta<select value={transactionAccount} onChange={e=>setTransactionAccount(e.target.value)}><option value="">Não informar</option>{accounts.filter(a=>a.active).map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
            <label className="notes-field">Observações<input value={transactionNotes} onChange={e=>setTransactionNotes(e.target.value)} maxLength={500} placeholder="Opcional"/></label>
          </div>
          {categories.filter(c=>c.kind===transactionKind).length===0 && <p className="form-hint">Ainda não há categorias deste tipo cadastradas. Você pode salvar sem categoria; a gestão de categorias será incluída na próxima evolução.</p>}
          <div className="form-actions"><button type="button" className="secondary-button" onClick={resetTransactionForm}>Cancelar</button><button className="primary-button" disabled={busy}>{busy?"Salvando...":editingTransactionId?"Salvar alterações":"Salvar lançamento"}</button></div>
        </form>}
        <div className="panel transaction-filters"><label>Buscar<input value={transactionSearch} onChange={e=>setTransactionSearch(e.target.value)} placeholder="Buscar pela descrição"/></label><label>Tipo<select value={transactionFilter} onChange={e=>setTransactionFilter(e.target.value as "all"|"income"|"expense")}><option value="all">Todos</option><option value="income">Receitas</option><option value="expense">Despesas</option></select></label><div className="filter-total"><span>Total no período</span><strong>{money(moduleTransactions.reduce((sum,t)=>sum+(t.kind==="income"?1:-1)*Number(t.amount),0))}</strong></div></div>
        {dashboardLoading ? <div className="dashboard-loading"><div className="spinner"/>Carregando lançamentos...</div> : <div className="panel module-list">
          <div className="panel-heading"><div><h3>{monthLabel(selectedMonth)}</h3><p>{moduleTransactions.length} lançamento(s) encontrados</p></div></div>
          {moduleTransactions.length ? <div className="transaction-table"><div className="transaction-head"><span>DESCRIÇÃO</span><span>CATEGORIA</span><span>DATA</span><span>VALOR</span><span>AÇÕES</span></div>{moduleTransactions.map(t=><div className="transaction-row module-transaction-row" key={t.id}><div className="transaction-description"><span className={"transaction-symbol "+t.kind}>{t.kind==="income"?<ArrowDownLeft size={16}/>:<ArrowUpRight size={16}/>}</span><strong>{t.description}</strong></div><span className="transaction-category">{t.category_id?categoryMap.get(t.category_id)??"Sem categoria":"Sem categoria"}</span><span className="transaction-date">{dateBR(t.occurred_on)}</span><strong className={t.kind==="income"?"positive-text":"negative-text"}>{t.kind==="expense"?"−":"+"} {money(Number(t.amount))}</strong><div className="row-actions"><button type="button" onClick={()=>openEditTransaction(t)} disabled={busy}>Editar</button><button type="button" className="danger-action" onClick={()=>removeTransaction(t.id)} disabled={busy}>Excluir</button></div></div>)}</div> : <div className="empty-state"><div className="empty-icon"><Wallet size={22}/></div><strong>Nenhum lançamento neste período</strong><p>Use “Novo lançamento” para registrar a primeira receita ou despesa.</p></div>}
        </div>}
      </section> : <>
      {dashboardError&&<div className="dashboard-alert"><AlertCircle size={17}/>{dashboardError}</div>}
      {dashboardLoading?<div className="dashboard-loading"><div className="spinner"/><span>Atualizando seus números...</span></div>:<>
        <section className="metric-grid">
          <article className="metric-card balance-card"><div className="metric-label">SALDO DO MÊS <span><Wallet size={17}/></span></div><strong>{money(balance)}</strong><small>{monthLabel(selectedMonth)}</small><div className="metric-foot"><span className={balance>=0?"positive-text":"negative-text"}>{balance>=0?"Resultado positivo":"Resultado negativo"}</span><span>Receitas − despesas</span></div></article>
          <article className="metric-card"><div className="metric-label">RECEITAS <span className="metric-icon income-icon"><TrendingUp size={17}/></span></div><strong className="positive-text">{money(income)}</strong><small>Entradas registradas no mês</small><div className="metric-foot"><span>+ {monthTransactions.filter(t=>t.kind==="income").length} lançamentos</span></div></article>
          <article className="metric-card"><div className="metric-label">DESPESAS <span className="metric-icon expense-icon"><TrendingDown size={17}/></span></div><strong className="negative-text">{money(expenses)}</strong><small>Saídas registradas no mês</small><div className="metric-foot"><span>− {monthTransactions.filter(t=>t.kind==="expense").length} lançamentos</span></div></article>
          <article className="metric-card"><div className="metric-label">DÍVIDAS ATIVAS <span className="metric-icon debt-icon"><ReceiptText size={17}/></span></div><strong>{money(debtBalance)}</strong><small>{debts.length} compromissos cadastrados</small><div className="metric-foot"><span>Parcelas mensais: {money(monthlyDebtPayments)}</span></div></article>
        </section>
        <section className="overview-grid"><article className="panel chart-panel"><div className="panel-heading"><div><h3>Fluxo financeiro</h3><p>Receitas e despesas nos últimos seis meses</p></div><span className="legend"><i className="legend-income"/> Receitas <i className="legend-expense"/> Despesas</span></div><div className="chart-area">{chartMonths.map((m)=>{const start=isoDate(m);const end=isoDate(new Date(m.getFullYear(),m.getMonth()+1,1));const rows=transactions.filter(t=>t.occurred_on>=start&&t.occurred_on<end);const inc=rows.filter(t=>t.kind==="income").reduce((s,t)=>s+Number(t.amount),0);const exp=rows.filter(t=>t.kind==="expense").reduce((s,t)=>s+Number(t.amount),0);return <div className="chart-column" key={start}><div className="bar-pair"><div className="bar-track"><div className="bar income-bar" style={{height:(inc?Math.max(4,inc/maxChart*100):0)+"%"}} title={"Receitas: "+money(inc)}/></div><div className="bar-track"><div className="bar expense-bar" style={{height:(exp?Math.max(4,exp/maxChart*100):0)+"%"}} title={"Despesas: "+money(exp)}/></div></div><span>{m.toLocaleDateString("pt-BR",{month:"short"}).replace(".","")}</span></div>})}</div><div className="chart-foot"><span>Comparativo mensal em R$</span><span>Atualizado automaticamente</span></div></article>
          <article className="panel invoice-panel"><div className="panel-heading"><div><h3>Faturas em aberto</h3><p>Saldo ainda não pago</p></div><CreditCard size={19}/></div><div className="invoice-total">{money(outstandingInvoices)}</div>{invoices.length?<div className="invoice-list">{invoices.slice(0,4).map(i=><div className="invoice-row" key={i.id}><div><strong>{i.cardName}</strong><span>Vencimento {dateBR(i.due_on)}</span></div><b>{money(i.outstanding)}</b></div>)}</div>:<div className="empty-inline">Nenhuma fatura em aberto cadastrada.</div>}</article></section>
        <section className="panel transactions-panel"><div className="panel-heading"><div><h3>Movimentações recentes</h3><p>Últimos lançamentos registrados</p></div><span className="view-note">Exibindo até 7 registros</span></div>{recentTransactions.length?<div className="transaction-table"><div className="transaction-head"><span>DESCRIÇÃO</span><span>CATEGORIA</span><span>DATA</span><span>VALOR</span></div>{recentTransactions.map(t=><div className="transaction-row" key={t.id}><div className="transaction-description"><span className={"transaction-symbol "+t.kind}>{t.kind==="income"?<ArrowDownLeft size={16}/>:t.kind==="expense"?<ArrowUpRight size={16}/>:<ArrowRight size={16}/>}</span><strong>{t.description}</strong></div><span className="transaction-category">{t.category_id?categoryMap.get(t.category_id)??"Sem categoria":"Sem categoria"}</span><span className="transaction-date">{dateBR(t.occurred_on)}</span><strong className={t.kind==="income"?"positive-text":t.kind==="expense"?"negative-text":""}>{t.kind==="expense"?"−":t.kind==="income"?"+":""} {money(Number(t.amount))}</strong></div>)}</div>:<div className="empty-state"><div className="empty-icon"><Wallet size={22}/></div><strong>Seu painel está pronto para começar</strong><p>Quando cadastrarmos suas receitas e despesas, os indicadores e gráficos serão preenchidos automaticamente.</p></div>}</section>
        <section className="dashboard-bottom"><div className="panel debt-summary"><div className="panel-heading"><div><h3>Compromissos financeiros</h3><p>Resumo das dívidas cadastradas</p></div><ReceiptText size={19}/></div>{debts.length?debts.slice(0,4).map(d=><div className="debt-row" key={d.id}><div><strong>{d.creditor}</strong><span>{d.description}</span></div><div><b>{money(Number(d.current_balance??0))}</b><small>Parcela: {money(Number(d.monthly_amount??0))}</small></div></div>):<div className="empty-inline">Nenhuma dívida cadastrada. Em breve você poderá registrar empréstimos, financiamentos e acordos.</div>}</div><div className="panel guidance-panel"><div className="guidance-icon"><HeartHandshake size={22}/></div><h3>Organização em conjunto</h3><p>Você e os demais membros da família compartilham o mesmo painel. Cada lançamento fica disponível para todos os integrantes autorizados.</p><div className="guidance-security"><ShieldCheck size={16}/> Ambiente familiar protegido</div></div></section>
      </>}</>}</div><footer className="dashboard-footer">Finanças da Família · Dados compartilhados com segurança · Valores em reais (R$)</footer></section>
  </main>;
}
