import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { ArrowDownLeft, ArrowRight, ArrowUpRight, CalendarDays, CheckCircle2, CreditCard, HeartHandshake, LogOut, ReceiptText, ShieldCheck, TrendingDown, TrendingUp, Wallet, AlertCircle, PiggyBank, RefreshCw, Pencil, Banknote } from "lucide-react";
import { isSupabaseConfigured, supabase } from "./supabase";

type Family = { id: string; name: string };
type Membership = { family_id: string; role: "owner" | "member" };
type Transaction = { id: string; kind: "income" | "expense" | "transfer"; description: string; amount: number | string; occurred_on: string; category_id: string | null; account_id?: string | null; due_on?: string | null; payment_status?: "paid"|"pending"|"partial"; paid_amount?: number|string };
type Debt = { id: string; debt_type: string; creditor: string; description: string; original_amount: number | string | null; current_balance: number | string | null; monthly_amount: number | string | null; annual_interest_rate: number | string | null; due_day: number | null; start_date: string | null; end_date: string | null; notes: string | null; active: boolean };
type FinancialGoal = { id:string; goal_name:string; goal_type:"savings"|"spending_limit"|"debt_payment"; target_month:string; target_amount:number|string; category_id:string|null; notes:string|null };
type DebtPayment = { id: string; debt_id: string; amount: number | string; principal_amount: number | string | null; interest_amount: number | string | null; paid_on: string; notes: string | null };
type Invoice = { id: string; credit_card_id: string; original_amount: number | string; due_on: string; reference_month: string };
type InvoicePaymentView = { id:string; invoice_id:string; amount:number|string; paid_on:string; transaction_id:string|null; cardName:string; reference_month:string };
type Category = { id: string; name: string; kind: string; color?: string | null };
type MonthlyBudget = { id: string; category_id: string | null; reference_month: string; planned_amount: number | string; notes: string | null };
type Account = { id: string; name: string; account_type: string; institution: string | null; opening_balance: number | string; active: boolean };
type Card = { id: string; name: string; issuer: string | null; credit_limit: number | string | null; closing_day: number | null; due_day: number | null; account_id: string | null; active: boolean };
type RecurringBill = { id: string; description: string; amount: number | string; due_day: number | null; category_id: string | null; account_id: string | null; active: boolean; start_date: string; end_date: string | null; frequency: "monthly" | "quarterly" | "yearly"; notes: string | null; accumulate_future_installments?: boolean };
type RecurringOccurrence = { id: string; recurring_bill_id: string; due_on: string; amount: number | string; paid_on: string; notes: string | null; transaction_id?: string | null };
type CashflowSource = {
  transactions: Array<{id:string;kind:"income"|"expense"|"transfer";description:string;amount:number|string;occurred_on:string;due_on:string|null;payment_status?:string|null;paid_amount?:number|string|null}>;
  debts: Array<{id:string;creditor:string;description:string;monthly_amount:number|string|null;due_day:number|null;start_date:string|null;end_date:string|null}>;
  debtPayments: Array<{debt_id:string;amount:number|string;paid_on:string;due_on:string|null;notes?:string|null}>;
  invoices: Array<{id:string;credit_card_id:string;original_amount:number|string;due_on:string}>;
  cards: Array<{id:string;name:string}>;
  charges: Array<{invoice_id:string;amount:number|string}>;
  invoicePayments: Array<{invoice_id:string;amount:number|string;paid_on:string}>;
  bills: RecurringBill[];
  occurrences: Array<{recurring_bill_id:string;due_on:string;amount:number|string;status?:string|null;paid_on?:string|null}>;
  overrides: Array<{source_type:string;source_id:string;due_on:string;amount:number|string}>;
  transactionPayments: Array<{transaction_id:string;amount:number|string;paid_on:string}>;
};
type ReportData = { transactions:Transaction[]; budgets:Array<{reference_month:string;planned_amount:number|string}>; debtPayments:Array<{amount:number|string;paid_on:string}>; invoicePayments:Array<{amount:number|string;paid_on:string}>; charges:Array<{amount:number|string;charged_on:string}> };
type FinancialAlert = { id:string; title:string; description:string; dueOn:string|null; amount:number; severity:"overdue"|"upcoming"|"warning"; source:string };
type PaymentEvent = { paidOn:string; amount:number };
type PayableItem = { id:string; groupId:string; title:string; source:"Empréstimo"|"Fatura de cartão"|"Conta recorrente"|"Despesa avulsa"; sourceId:string; dueOn:string; total:number; paid:number; outstanding:number; status:"open"|"paid"; accumulateFuture?:boolean; debtInfo?:{originalAmount:number|null;currentBalance:number|null;monthlyAmount:number|null;dueDay:number|null;endDate:string|null}; paymentEvents:PaymentEvent[] };

type BankImportRow = { id:string; date:string; description:string; amount:number; kind:"income"|"expense"; category_id:string|null; duplicate:boolean; account_id:string };
const normalizeImportText=(value:string)=>value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]/g,"").slice(0,100);
const parseBankStatement=(text:string,extension:string):Omit<BankImportRow,"id"|"duplicate"|"account_id"|"category_id">[]=>{
  const rows:Omit<BankImportRow,"id"|"duplicate"|"account_id"|"category_id">[]=[];
  if(extension==="ofx"){
    const blocks=text.match(/<STMTTRN>[\s\S]*?(?=<STMTTRN>|<\/BANKTRANLIST>|$)/gi)??[];
    for(const block of blocks){
      const get=(tag:string)=>block.match(new RegExp("<"+tag+">\\s*([^<\\r\\n]+)","i"))?.[1]?.trim()??"";
      const rawDate=get("DTPOSTED").slice(0,8),rawAmount=Number(get("TRNAMT").replace(",","."));
      const date=rawDate.length===8?rawDate.slice(0,4)+"-"+rawDate.slice(4,6)+"-"+rawDate.slice(6,8):"";
      const description=(get("NAME")||get("MEMO")||"Movimentação bancária").replace(/\s+/g," ").trim();
      if(date&&Number.isFinite(rawAmount)&&rawAmount!==0)rows.push({date,description,amount:Math.abs(rawAmount),kind:rawAmount>0?"income":"expense"});
    }
    return rows;
  }
  const lines=text.replace(/^\uFEFF/,"").split(/\r?\n/).filter(x=>x.trim());
  if(lines.length<2)throw new Error("O CSV precisa ter cabeçalho e ao menos uma movimentação.");
  const first=lines[0],delimiter=(first.match(/;/g)||[]).length>(first.match(/,/g)||[]).length?";":(first.match(/\t/g)||[]).length>(first.match(/,/g)||[]).length?"\t":",";
  const split=(line:string)=>{const out:string[]=[];let value="",quoted=false;for(let i=0;i<line.length;i++){const ch=line[i];if(ch==='"'&&line[i+1]==='"'&&quoted){value+='"';i++;}else if(ch==='"')quoted=!quoted;else if(ch===delimiter&&!quoted){out.push(value.trim());value="";}else value+=ch;}out.push(value.trim());return out;};
  const headers=split(first).map(x=>normalizeImportText(x));
  const find=(names:string[])=>headers.findIndex(h=>names.some(n=>h===normalizeImportText(n)||h.includes(normalizeImportText(n))));
  const dateIx=find(["data","date","dtlancto","datamovimento"]),descIx=find(["descricao","historico","memo","description","lancamento"]),amountIx=find(["valor","amount","value"]);
  const typeIx=find(["tipo","type","natureza","credito debito"]),debitIx=find(["debito","debit"]),creditIx=find(["credito","credit"]);
  if(dateIx<0||descIx<0||amountIx<0)throw new Error("Não identifiquei as colunas de data, descrição e valor. Use cabeçalhos como Data, Descrição e Valor.");
  for(const line of lines.slice(1)){
    const cols=split(line);if(!cols[dateIx]||!cols[descIx]||!cols[amountIx])continue;
    const rawDate=cols[dateIx].trim();let date="";
    if(/^\d{4}-\d{2}-\d{2}/.test(rawDate))date=rawDate.slice(0,10);
    else if(/^\d{2}\/\d{2}\/\d{4}$/.test(rawDate)){const [d,m,y]=rawDate.split("/");date=y+"-"+m+"-"+d;}
    else if(/^\d{8}$/.test(rawDate))date=rawDate.slice(0,4)+"-"+rawDate.slice(4,6)+"-"+rawDate.slice(6,8);
    const raw=cols[amountIx].replace(/R\$|\s/g,"").replace(/\.(?=\d{3}(?:\D|$))/g,"").replace(",",".");
    let amount=Math.abs(Number(raw));if(!date||!Number.isFinite(amount)||amount<=0)continue;
    const kindText=(typeIx>=0?cols[typeIx]:"").toLowerCase();
    const kind: "income"|"expense"=creditIx>=0&&cols[creditIx]?"income":debitIx>=0&&cols[debitIx]?"expense":/credito|credit|entrada|receita/.test(kindText)?"income":"expense";
    if(/^-/.test(cols[amountIx].trim()))rows.push({date,description:cols[descIx],amount,kind:"expense"});
    else rows.push({date,description:cols[descIx],amount,kind});
  }
  return rows;
};

type CashflowMonth = { month:Date; income:number; expenses:number; recurring:number; debts:number; invoices:number; pendingExpenses:number; projectedOutflow:number; result:number; details:Array<{id:string;title:string;dueOn:string;amount:number;kind:string}> };

const money = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dateBR = (v: string) => new Date(v + "T12:00:00").toLocaleDateString("pt-BR");
const monthLabel = (v: Date) => v.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
const monthStart = (v: Date) => new Date(v.getFullYear(), v.getMonth(), 1);
const isoDate = (v: Date) => v.getFullYear() + "-" + String(v.getMonth()+1).padStart(2,"0") + "-" + String(v.getDate()).padStart(2,"0");
const recurringDueDate = (bill: RecurringBill, month: Date): string | null => {
  const start = new Date(bill.start_date + "T12:00:00");
  const delta = (month.getFullYear()-start.getFullYear())*12 + month.getMonth()-start.getMonth();
  const interval = bill.frequency === "quarterly" ? 3 : bill.frequency === "yearly" ? 12 : 1;
  if (delta < 0 || delta % interval !== 0) return null;
  const day = bill.due_day ?? start.getDate();
  const due = new Date(month.getFullYear(),month.getMonth(),Math.min(day,new Date(month.getFullYear(),month.getMonth()+1,0).getDate()));
  const value = isoDate(due);
  if (value < bill.start_date || (bill.end_date && value > bill.end_date)) return null;
  return value;
};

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
  const [cashflowData,setCashflowData]=useState<CashflowSource|null>(null);
  const [cashflowLoading,setCashflowLoading]=useState(false);
  const [reportYear,setReportYear]=useState(new Date().getFullYear());
  const [reportData,setReportData]=useState<ReportData|null>(null);
  const [reportLoading,setReportLoading]=useState(false);
  const [reportError,setReportError]=useState("");
  const [financialAlerts,setFinancialAlerts]=useState<FinancialAlert[]>([]);
  const [alertsLoading,setAlertsLoading]=useState(false);
  const [alertsError,setAlertsError]=useState("");
  const [payables,setPayables]=useState<PayableItem[]>([]);
  const [payablesLoading,setPayablesLoading]=useState(false);
  const [payablesError,setPayablesError]=useState("");
  const [payablesFilter,setPayablesFilter]=useState<"open"|"month"|"overdue"|"paid"|"all"|"due-month-open"|"paid-month">("open");
  const [overviewFilter,setOverviewFilter]=useState<"all"|"income"|"expense"|"debts"|"recent">("recent");
  const [expandedPayableGroups,setExpandedPayableGroups]=useState<Record<string,boolean>>({});
  const [editingPayable,setEditingPayable]=useState<PayableItem|null>(null);
  const [payableEditAmount,setPayableEditAmount]=useState("");
  const [payableEditDueOn,setPayableEditDueOn]=useState("");
  const [payingPayable,setPayingPayable]=useState<PayableItem|null>(null);
  const [payablePaymentAmount,setPayablePaymentAmount]=useState("");
  const [payablePaymentDate,setPayablePaymentDate]=useState(isoDate(new Date()));
  const [payablePaymentAccount,setPayablePaymentAccount]=useState("");
  const [payablePaymentInterest,setPayablePaymentInterest]=useState("0");
  const payableActionFormRef=useRef<HTMLFormElement|null>(null);
  useEffect(()=>{if(!payingPayable&&!editingPayable)return;const timer=window.setTimeout(()=>{const form=payableActionFormRef.current;if(!form)return;form.scrollIntoView({behavior:"smooth",block:"center"});const field=form.querySelector<HTMLInputElement>('input:not([type="hidden"]):not([disabled])');field?.focus({preventScroll:true});if(field?.type==="number")field.select();},100);return()=>window.clearTimeout(timer);},[payingPayable,editingPayable]);
  const returnToPayableRow=(id:string)=>{window.setTimeout(()=>{const row=Array.from(document.querySelectorAll<HTMLElement>("[data-payable-row]")).find(el=>el.dataset.payableRow===id);row?.scrollIntoView({behavior:"smooth",block:"center"});},120);};
  const [cashflowError,setCashflowError]=useState("");
  const [financialGoals,setFinancialGoals]=useState<FinancialGoal[]>([]); const [goalProgress,setGoalProgress]=useState<Record<string,number>>({}); const [editingGoalId,setEditingGoalId]=useState<string|null>(null); const [goalCategoryId,setGoalCategoryId]=useState("");
  const [goalName,setGoalName]=useState(""); const [goalType,setGoalType]=useState<FinancialGoal["goal_type"]>("savings"); const [goalAmount,setGoalAmount]=useState(""); const [goalNotes,setGoalNotes]=useState(""); const [showGoalForm,setShowGoalForm]=useState(false);
  const [extraDebtBudget,setExtraDebtBudget]=useState("0"); const [payoffStrategy,setPayoffStrategy]=useState<"snowball"|"avalanche">("snowball");
  const [debts, setDebts] = useState<Debt[]>([]);
  const [debtPayments,setDebtPayments]=useState<DebtPayment[]>([]);
  const [showDebtForm,setShowDebtForm]=useState(false);
  const [editingDebtId,setEditingDebtId]=useState<string|null>(null);
  const [debtType,setDebtType]=useState("agreement"); const [debtCreditor,setDebtCreditor]=useState(""); const [debtDescription,setDebtDescription]=useState(""); const [debtOriginal,setDebtOriginal]=useState(""); const [debtBalanceInput,setDebtBalanceInput]=useState(""); const [debtMonthly,setDebtMonthly]=useState(""); const [debtInterestRate,setDebtInterestRate]=useState(""); const [debtDueDay,setDebtDueDay]=useState(""); const [debtStartDate,setDebtStartDate]=useState(""); const [debtEndDate,setDebtEndDate]=useState(""); const [debtNotes,setDebtNotes]=useState("");
  const [paymentDebtId,setPaymentDebtId]=useState<string|null>(null); const [debtPaymentTotal,setDebtPaymentTotal]=useState(""); const [debtPaymentInterest,setDebtPaymentInterest]=useState("0"); const [debtPaymentDate,setDebtPaymentDate]=useState(isoDate(new Date())); const [debtPaymentAccount,setDebtPaymentAccount]=useState(""); const [debtPaymentNotes,setDebtPaymentNotes]=useState("");
  const [invoices, setInvoices] = useState<Array<Invoice & { cardName: string; outstanding: number; paidAmount:number; totalAmount:number }>>([]);
  const [invoicePaymentRows,setInvoicePaymentRows]=useState<InvoicePaymentView[]>([]);
  const [cards, setCards] = useState<Card[]>([]);
  const [showCardForm,setShowCardForm]=useState(false);
  const [editingCardId,setEditingCardId]=useState<string|null>(null);
  const [cardName,setCardName]=useState(""); const [cardIssuer,setCardIssuer]=useState(""); const [cardLimit,setCardLimit]=useState(""); const [cardClosingDay,setCardClosingDay]=useState(""); const [cardDueDay,setCardDueDay]=useState(""); const [cardAccount,setCardAccount]=useState("");
  const [showInvoiceForm,setShowInvoiceForm]=useState(false); const [editingInvoiceId,setEditingInvoiceId]=useState<string|null>(null); const [invoiceCardId,setInvoiceCardId]=useState(""); const [invoiceReferenceMonth,setInvoiceReferenceMonth]=useState(()=>isoDate(monthStart(new Date()))); const [invoiceDueOn,setInvoiceDueOn]=useState(""); const [invoiceAmount,setInvoiceAmount]=useState("");
  const [paymentInvoiceId,setPaymentInvoiceId]=useState<string|null>(null); const [paymentAmount,setPaymentAmount]=useState(""); const [paymentDate,setPaymentDate]=useState(isoDate(new Date())); const [paymentAccount,setPaymentAccount]=useState("");
  const [chargeInvoiceId,setChargeInvoiceId]=useState<string|null>(null); const [chargeType,setChargeType]=useState("interest"); const [chargeDescription,setChargeDescription]=useState(""); const [chargeAmount,setChargeAmount]=useState(""); const [chargeDate,setChargeDate]=useState(isoDate(new Date()));
  const [categories, setCategories] = useState<Category[]>([]);
  const [budgets,setBudgets]=useState<MonthlyBudget[]>([]);
  const [recurringBills,setRecurringBills]=useState<RecurringBill[]>([]);
  const [recurringOccurrences,setRecurringOccurrences]=useState<RecurringOccurrence[]>([]);
  const [recurringInstallmentOverrides,setRecurringInstallmentOverrides]=useState<Array<{source_id:string;due_on:string;amount:number|string}>>([]); const [recurringPayBillId,setRecurringPayBillId]=useState<string|null>(null); const [recurringPayDueOn,setRecurringPayDueOn]=useState(""); const [recurringPayAmount,setRecurringPayAmount]=useState("");
  const [showRecurringForm,setShowRecurringForm]=useState(false);
  const [editingRecurringId,setEditingRecurringId]=useState<string|null>(null);
  const [recurringDescription,setRecurringDescription]=useState("");
  const [recurringAmount,setRecurringAmount]=useState("");
  const [recurringDueDay,setRecurringDueDay]=useState("5");
  const [recurringCategory,setRecurringCategory]=useState("");
  const [recurringAccount,setRecurringAccount]=useState("");
  const [recurringFrequency,setRecurringFrequency]=useState<"monthly"|"quarterly"|"yearly">("monthly");
  const [recurringStartDate,setRecurringStartDate]=useState(isoDate(new Date()));
  const [recurringEndDate,setRecurringEndDate]=useState("");
  const [recurringNotes,setRecurringNotes]=useState("");
  const [recurringAccumulateFuture,setRecurringAccumulateFuture]=useState(false);
  const [showBudgetForm,setShowBudgetForm]=useState(false);
  const [editingBudgetId,setEditingBudgetId]=useState<string|null>(null);
  const [budgetCategory,setBudgetCategory]=useState("");
  const [budgetAmount,setBudgetAmount]=useState("");
  const [budgetNotes,setBudgetNotes]=useState("");
  const [selectedMonth, setSelectedMonth] = useState(() => monthStart(new Date()));
  const [activeView, setActiveView] = useState<"overview" | "transactions" | "accounts" | "categories" | "cards" | "debts" | "budget" | "recurring" | "cashflow" | "planning" | "reports" | "alerts" | "import" | "payables">("overview");
  const [bankImportRows,setBankImportRows]=useState<BankImportRow[]>([]);
  const [bankImportFile,setBankImportFile]=useState("");
  const [bankImportAccount,setBankImportAccount]=useState("");
  const [bankImportLoading,setBankImportLoading]=useState(false);
  const [bankImportError,setBankImportError]=useState("");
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
  const [transactionDueOn,setTransactionDueOn]=useState(isoDate(new Date()));
  const [transactionPaymentStatus,setTransactionPaymentStatus]=useState<"paid"|"pending"|"partial">("pending");
  const [transactionPaidAmount,setTransactionPaidAmount]=useState("0");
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
        client.from("debts").select("id,debt_type,creditor,description,original_amount,current_balance,monthly_amount,annual_interest_rate,due_day,start_date,end_date,notes,active").eq("family_id",family.id).eq("active",true),
        client.from("credit_card_invoices").select("id,credit_card_id,original_amount,due_on,reference_month").eq("family_id",family.id).order("due_on",{ascending:true}),
        client.from("categories").select("id,name,kind").eq("family_id",family.id),
        client.from("credit_cards").select("id,name,issuer,credit_limit,closing_day,due_day,account_id,active").eq("family_id",family.id).order("name"),
        client.from("accounts").select("id,name,account_type,institution,opening_balance,active").eq("family_id",family.id).order("name"),
        client.from("monthly_budgets").select("id,category_id,reference_month,planned_amount,notes").eq("family_id",family.id).eq("reference_month",isoDate(selectedMonth))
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
      setCards(cards);
      const cardMap = new Map(cards.map((c) => [c.id,c.name]));
      const chargeMap = new Map<string,number>(); const paymentMap = new Map<string,number>();
      charges.forEach((r) => chargeMap.set(r.invoice_id,(chargeMap.get(r.invoice_id)??0)+Number(r.amount)));
      payments.forEach((r) => paymentMap.set(r.invoice_id,(paymentMap.get(r.invoice_id)??0)+Number(r.amount)));
      setTransactions(txs);
      setDebts((results[1].data ?? []) as Debt[]);
      setInvoices(invoiceRows.map((i) => ({...i,cardName:cardMap.get(i.credit_card_id)??"Cartão",paidAmount:paymentMap.get(i.id)??0,totalAmount:Number(i.original_amount)+(chargeMap.get(i.id)??0),outstanding:Math.max(0,Number(i.original_amount)+(chargeMap.get(i.id)??0)-(paymentMap.get(i.id)??0))})).filter((i) => i.outstanding>0));
      setCategories((results[3].data ?? []) as Category[]);
      setAccounts((results[5].data ?? []) as Account[]);
      setBudgets((results[6].data ?? []) as MonthlyBudget[]);
      setDashboardLoading(false);
    };
    void loadDashboard();
    return () => { alive = false; };
  }, [client,family?.id,selectedMonth]);

  const refreshAlertsData=async()=>{
    if(!client||!family?.id)return;
    setAlertsLoading(true);setAlertsError("");
    const today=new Date();today.setHours(0,0,0,0);
    const monthStartDate=new Date(today.getFullYear(),today.getMonth(),1);
    const horizon=new Date(today.getFullYear(),today.getMonth()+2,0);
    const from=isoDate(monthStartDate),until=isoDate(horizon);
    try{
      const [billResult,occResult,debtResult,invoiceResult,budgetResult,txResult,goalResult,goalDebtPaymentsResult,goalInvoicePaymentsResult]=await Promise.all([
        client.from("recurring_bills").select("id,description,amount,due_day,active,start_date,end_date,frequency,accumulate_future_installments").eq("family_id",family.id).eq("active",true),
        client.from("recurring_bill_occurrences").select("recurring_bill_id,due_on,paid_on,amount").eq("family_id",family.id).gte("due_on",from).lte("due_on",until),
        client.from("debts").select("id,creditor,description,monthly_amount,due_day,start_date,end_date,active").eq("family_id",family.id).eq("active",true),
        client.from("credit_card_invoices").select("id,credit_card_id,original_amount,due_on,reference_month").eq("family_id",family.id).lte("due_on",until),
        client.from("monthly_budgets").select("id,category_id,planned_amount").eq("family_id",family.id).eq("reference_month",from),
        client.from("transactions").select("id,kind,amount,occurred_on,category_id,notes").eq("family_id",family.id).in("kind",["income","expense"]).gte("occurred_on",from).lte("occurred_on",isoDate(today)),
        client.from("financial_goals").select("id,goal_name,goal_type,target_amount,category_id").eq("family_id",family.id).eq("target_month",from),
        client.from("debt_payments").select("amount,paid_on").eq("family_id",family.id).gte("paid_on",from).lte("paid_on",isoDate(today)),
        client.from("credit_card_invoice_payments").select("amount,paid_on").eq("family_id",family.id).gte("paid_on",from).lte("paid_on",isoDate(today))
      ]);
      const failed=[billResult,occResult,debtResult,invoiceResult,budgetResult,txResult,goalResult,goalDebtPaymentsResult,goalInvoicePaymentsResult].find(x=>x.error);
      if(failed?.error)throw failed.error;
      const alerts:FinancialAlert[]=[];
      const occurrenceRows=occResult.data??[];
      const addDateAlert=(id:string,title:string,description:string,dueOn:string,amount:number,source:string)=>{
        const due=new Date(dueOn+"T12:00:00");const days=Math.round((due.getTime()-today.getTime())/86400000);
        alerts.push({id,title,description,dueOn,amount,severity:days<0?"overdue":"upcoming",source});
      };
      const bills=(billResult.data??[]) as RecurringBill[];
      for(const bill of bills){
        for(let offset=0;offset<2;offset++){
          const month=new Date(today.getFullYear(),today.getMonth()+offset,1);
          const due=recurringDueDate(bill as RecurringBill,month);
          if(!due||due>until||due<from)continue;
          const paid=occurrenceRows.filter(o=>o.recurring_bill_id===bill.id&&o.due_on===due).reduce((sum,o)=>sum+Number(o.amount),0);const remaining=Math.max(0,Number(bill.amount)-paid);if(remaining<=0.009)continue;
          const days=Math.round((new Date(due+"T12:00:00").getTime()-today.getTime())/86400000);
          if(days<=14)addDateAlert("bill-"+bill.id+"-"+due,bill.description,"Conta recorrente · "+(days<0?"Vencida":"Vence em "+days+" dia(s)"),due,remaining,"Conta recorrente");
        }
      }
      const debtRows=debtResult.data??[];
      const debtIds=debtRows.map(d=>d.id);
      let debtPaymentsRows:Array<{debt_id:string;amount:number|string;paid_on:string}>=[];
      if(debtIds.length){
        const paymentResult=await client.from("debt_payments").select("debt_id,amount,paid_on").eq("family_id",family.id).in("debt_id",debtIds).gte("paid_on",from).lte("paid_on",until);
        if(paymentResult.error)throw paymentResult.error;
        debtPaymentsRows=paymentResult.data??[];
      }
      for(const debt of debtRows){
        if(!debt.due_day||!debt.monthly_amount||Number(debt.monthly_amount)<=0)continue;
        for(let offset=0;offset<2;offset++){
          const month=new Date(today.getFullYear(),today.getMonth()+offset,1);
          const last=new Date(month.getFullYear(),month.getMonth()+1,0).getDate();
          const due=isoDate(new Date(month.getFullYear(),month.getMonth(),Math.min(Number(debt.due_day),last)));
          if(due<from||due>until||(debt.start_date&&due<debt.start_date)||(debt.end_date&&due>debt.end_date))continue;
          const monthKey=due.slice(0,7);
          const paid=debtPaymentsRows.filter(p=>p.debt_id===debt.id&&p.paid_on.slice(0,7)===monthKey).reduce((sum,p)=>sum+Number(p.amount),0);
          const outstanding=Math.max(0,Number(debt.monthly_amount)-paid);
          const days=Math.round((new Date(due+"T12:00:00").getTime()-today.getTime())/86400000);
          if(outstanding>0&&days<=14)addDateAlert("debt-"+debt.id+"-"+monthKey,debt.creditor+" · "+debt.description,"Parcela mensal "+(days<0?"em atraso":"com vencimento próximo"),due,outstanding,"Dívida / acordo");
        }
      }
      const invoiceRows=invoiceResult.data??[];
      const invoiceIds=invoiceRows.map(i=>i.id);
      let chargeRows:Array<{invoice_id:string;amount:number|string}>=[];
      let invoicePaymentRows:Array<{invoice_id:string;amount:number|string}>=[];
      if(invoiceIds.length){
        const [chargeResult,paymentResult]=await Promise.all([
          client.from("invoice_charges").select("invoice_id,amount").eq("family_id",family.id).in("invoice_id",invoiceIds),
          client.from("credit_card_invoice_payments").select("invoice_id,amount,paid_on").eq("family_id",family.id).in("invoice_id",invoiceIds)
        ]);
        if(chargeResult.error)throw chargeResult.error;if(paymentResult.error)throw paymentResult.error;
        chargeRows=chargeResult.data??[];invoicePaymentRows=paymentResult.data??[];
      }
      const cardsResult=await client.from("credit_cards").select("id,name").eq("family_id",family.id);
      if(cardsResult.error)throw cardsResult.error;
      const cardNames=new Map((cardsResult.data??[]).map(card=>[card.id,card.name]));
      for(const invoice of invoiceRows){
        const charges=chargeRows.filter(x=>x.invoice_id===invoice.id).reduce((sum,x)=>sum+Number(x.amount),0);
        const paid=invoicePaymentRows.filter(x=>x.invoice_id===invoice.id).reduce((sum,x)=>sum+Number(x.amount),0);
        const outstanding=Math.max(0,Number(invoice.original_amount)+charges-paid);
        if(outstanding<=0)continue;
        const days=Math.round((new Date(invoice.due_on+"T12:00:00").getTime()-today.getTime())/86400000);
        if(days<=14)addDateAlert("invoice-"+invoice.id,(cardNames.get(invoice.credit_card_id)??"Cartão")+" · Fatura em aberto",days<0?"Fatura vencida":"Vencimento em "+days+" dia(s)",invoice.due_on,outstanding,"Fatura de cartão");
      }
      const expenses=(txResult.data??[]).filter(t=>t.kind==="expense");
      const categoryResult=await client.from("categories").select("id,name").eq("family_id",family.id);
      if(categoryResult.error)throw categoryResult.error;
      const categoryNames=new Map((categoryResult.data??[]).map(cat=>[cat.id,cat.name]));
      for(const budget of budgetResult.data??[]){
        const planned=Number(budget.planned_amount);
        const spent=expenses.filter(t=>t.category_id===budget.category_id).reduce((sum,t)=>sum+Number(t.amount),0);
        const pct=planned>0?spent/planned*100:0;
        if(pct>=80){
          const name=categoryNames.get(budget.category_id)??"Categoria";
          alerts.push({id:"budget-"+budget.id,title:"Orçamento: "+name,description:pct>=100?"Limite mensal ultrapassado":"Atenção: "+Math.round(pct)+"% do limite utilizado",dueOn:null,amount:spent,severity:"warning",source:"Orçamento familiar"});
        }
      }
      const goalTransactions=txResult.data??[];
      const incomeTotal=goalTransactions.filter(t=>t.kind==="income").reduce((sum,t)=>sum+Number(t.amount),0);
      const expenseTotal=goalTransactions.filter(t=>t.kind==="expense"&&!String(t.notes??"").startsWith("Pagamento de fatura de cartão")).reduce((sum,t)=>sum+Number(t.amount),0);
      const debtGoalTotal=(goalDebtPaymentsResult.data??[]).reduce((sum,p)=>sum+Number(p.amount),0);
      const invoiceGoalTotal=(goalInvoicePaymentsResult.data??[]).reduce((sum,p)=>sum+Number(p.amount),0);
      const savingsActual=Math.max(0,incomeTotal-expenseTotal-debtGoalTotal-invoiceGoalTotal);
      const dayOfMonth=today.getDate();
      for(const goal of goalResult.data??[]){
        const target=Number(goal.target_amount);
        const actual=goal.goal_type==="savings"?savingsActual:goal.goal_type==="debt_payment"?debtGoalTotal:goalTransactions.filter(t=>t.kind==="expense"&&goal.category_id&&t.category_id===goal.category_id).reduce((sum,t)=>sum+Number(t.amount),0);
        const ratio=target>0?actual/target:0;
        const name=goal.goal_name;
        if(ratio>=1){
          alerts.push({id:"goal-"+goal.id,title:"Meta concluída: "+name,description:"O valor-alvo mensal foi alcançado.",dueOn:null,amount:actual,severity:"warning",source:"Meta financeira"});
        }else if(goal.goal_type==="spending_limit"&&ratio>=0.8){
          alerts.push({id:"goal-"+goal.id,title:"Meta próxima do limite: "+name,description:"Já foram utilizados "+Math.round(ratio*100)+"% do limite.",dueOn:null,amount:actual,severity:"warning",source:"Meta financeira"});
        }else if((goal.goal_type==="savings"||goal.goal_type==="debt_payment")&&dayOfMonth>=20&&ratio<0.7){
          alerts.push({id:"goal-"+goal.id,title:"Meta em risco: "+name,description:"O realizado está abaixo de 70% do objetivo nesta altura do mês.",dueOn:null,amount:actual,severity:"warning",source:"Meta financeira"});
        }
      }
      const severityRank={overdue:0,warning:1,upcoming:2};
      alerts.sort((a,b)=>severityRank[a.severity]-severityRank[b.severity]||(a.dueOn??"9999").localeCompare(b.dueOn??"9999"));
      setFinancialAlerts(alerts);
    }catch(e){setAlertsError(e instanceof Error?e.message:"Não foi possível carregar os alertas financeiros.");}
    finally{setAlertsLoading(false);}
  };
  useEffect(()=>{if(activeView==="alerts")void refreshAlertsData();},[activeView,family?.id]);

  const refreshReportData=async()=>{
    if(!client||!family?.id)return;
    setReportLoading(true);setReportError("");
    const start=reportYear+"-01-01",end=(reportYear+1)+"-01-01";
    const results=await Promise.all([
      client.from("transactions").select("id,kind,description,amount,occurred_on,category_id,account_id").eq("family_id",family.id).gte("occurred_on",start).lt("occurred_on",end).order("occurred_on"),
      client.from("monthly_budgets").select("reference_month,planned_amount").eq("family_id",family.id).gte("reference_month",start).lt("reference_month",end),
      client.from("debt_payments").select("amount,paid_on").eq("family_id",family.id).gte("paid_on",start).lt("paid_on",end),
      client.from("credit_card_invoice_payments").select("amount,paid_on").eq("family_id",family.id).gte("paid_on",start).lt("paid_on",end),
      client.from("invoice_charges").select("amount,charged_on").eq("family_id",family.id).gte("charged_on",start).lt("charged_on",end)
    ]);
    const failed=results.find(r=>r.error);
    if(failed?.error){setReportError(failed.error.message);setReportLoading(false);return;}
    setReportData({transactions:(results[0].data??[]) as Transaction[],budgets:(results[1].data??[]) as ReportData["budgets"],debtPayments:(results[2].data??[]) as ReportData["debtPayments"],invoicePayments:(results[3].data??[]) as ReportData["invoicePayments"],charges:(results[4].data??[]) as ReportData["charges"]});
    setReportLoading(false);
  };
  useEffect(()=>{if(activeView==="reports")void refreshReportData();},[activeView,reportYear,family?.id]);
  const reportMonths=useMemo(()=>Array.from({length:12},(_,index)=>{
    const month=index+1,key=reportYear+"-"+String(month).padStart(2,"0");
    const rows=(reportData?.transactions??[]).filter(t=>t.occurred_on.slice(0,7)===key);
    const income=rows.filter(t=>t.kind==="income").reduce((sum,t)=>sum+Number(t.amount),0);
    const expenses=rows.filter(t=>t.kind==="expense").reduce((sum,t)=>sum+Number(t.amount),0);
    const planned=(reportData?.budgets??[]).filter(b=>b.reference_month.slice(0,7)===key).reduce((sum,b)=>sum+Number(b.planned_amount),0);
    const debtPaid=(reportData?.debtPayments??[]).filter(p=>p.paid_on.slice(0,7)===key).reduce((sum,p)=>sum+Number(p.amount),0);
    const cardsPaid=(reportData?.invoicePayments??[]).filter(p=>p.paid_on.slice(0,7)===key).reduce((sum,p)=>sum+Number(p.amount),0);
    const charges=(reportData?.charges??[]).filter(p=>p.charged_on.slice(0,7)===key).reduce((sum,p)=>sum+Number(p.amount),0);
    return {month,key,income,expenses,result:income-expenses,planned,debtPaid,cardsPaid,charges,count:rows.length};
  }),[reportData,reportYear]);
  const reportTotals=useMemo(()=>reportMonths.reduce((acc,m)=>({income:acc.income+m.income,expenses:acc.expenses+m.expenses,result:acc.result+m.result,planned:acc.planned+m.planned,debtPaid:acc.debtPaid+m.debtPaid,cardsPaid:acc.cardsPaid+m.cardsPaid,charges:acc.charges+m.charges}),{income:0,expenses:0,result:0,planned:0,debtPaid:0,cardsPaid:0,charges:0}),[reportMonths]);
  const reportCategories=useMemo(()=>{
    const totals=new Map<string,number>();
    (reportData?.transactions??[]).filter(t=>t.kind==="expense").forEach(t=>{const key=t.category_id??"uncategorized";totals.set(key,(totals.get(key)??0)+Number(t.amount));});
    return [...totals.entries()].map(([id,amount])=>({id,name:id==="uncategorized"?"Sem categoria":categories.find(c=>c.id===id)?.name??"Categoria",amount})).sort((a,b)=>b.amount-a.amount);
  },[reportData,categories]);
  const exportAnnualReport=()=>{
    const header=["Mês","Receitas","Despesas","Resultado","Orçamento planejado","Pagamentos de dívidas","Pagamentos de faturas","Encargos de faturas","Lançamentos"];
    const rows=reportMonths.map(m=>[m.key,m.income,m.expenses,m.result,m.planned,m.debtPaid,m.cardsPaid,m.charges,m.count]);
    const categoryRows=[["Categorias de despesas"],["Categoria","Total"],...reportCategories.map(c=>[c.name,c.amount])];
    const csv=[header,...rows,[],...categoryRows].map(row=>row.map(value=>'"'+String(value??"").replace(/"/g,'""')+'"').join(";")).join("\r\n");
    const blob=new Blob(["\uFEFF",csv],{type:"text/csv;charset=utf-8;"});
    const url=URL.createObjectURL(blob);const link=document.createElement("a");link.href=url;link.download="relatorio-financeiro-"+reportYear+".csv";document.body.appendChild(link);link.click();link.remove();URL.revokeObjectURL(url);
  };
  const cashflowMonths=useMemo<CashflowMonth[]>(()=>{
    if(!cashflowData)return [];
    const invoiceChargeMap=new Map<string,number>(),invoicePaymentMap=new Map<string,number>();
    cashflowData.charges.forEach(x=>invoiceChargeMap.set(x.invoice_id,(invoiceChargeMap.get(x.invoice_id)??0)+Number(x.amount)));
    cashflowData.invoicePayments.forEach(x=>invoicePaymentMap.set(x.invoice_id,(invoicePaymentMap.get(x.invoice_id)??0)+Number(x.amount)));
    const cardNames=new Map(cashflowData.cards.map(x=>[x.id,x.name]));
    const transactionPaymentMap=new Map<string,Array<{amount:number;paid_on:string}>>();
    cashflowData.transactionPayments.forEach(p=>{const rows=transactionPaymentMap.get(p.transaction_id)??[];rows.push({amount:Number(p.amount),paid_on:p.paid_on});transactionPaymentMap.set(p.transaction_id,rows);});
    return Array.from({length:6},(_,index)=>{
      const month=new Date(selectedMonth.getFullYear(),selectedMonth.getMonth()+index,1);
      const start=isoDate(month),end=isoDate(new Date(month.getFullYear(),month.getMonth()+1,1));
      const monthTransactions=cashflowData.transactions.filter(x=>x.occurred_on>=start&&x.occurred_on<end);
      const income=monthTransactions.filter(x=>x.kind==="income"&&x.payment_status!=="pending").reduce((sum,x)=>sum+(x.payment_status==="partial"?Number(x.paid_amount??0):Number(x.amount)),0);
      const details:Array<{id:string;title:string;dueOn:string;amount:number;kind:string}>=[];
      let expenses=0,recurring=0,debtsTotal=0,invoicesTotal=0,pendingExpenses=0;
      for(const tx of cashflowData.transactions.filter(x=>x.kind==="expense")){
        const history=transactionPaymentMap.get(tx.id)??[];
        if(history.length){
          expenses+=history.filter(p=>p.paid_on>=start&&p.paid_on<end).reduce((sum,p)=>sum+p.amount,0);
        }else if(tx.occurred_on>=start&&tx.occurred_on<end){
          if(tx.payment_status==="pending")continue;
          expenses+=tx.payment_status==="partial"?Number(tx.paid_amount??0):Number(tx.amount);
        }
      }
      expenses+=cashflowData.debtPayments.filter(p=>p.paid_on>=start&&p.paid_on<end&&!((p.notes??"").toLocaleLowerCase("pt-BR").includes("migrad"))).reduce((sum,p)=>sum+Number(p.amount),0);
      const consumedPendingIds=new Set<string>();
      for(const bill of cashflowData.bills){
        if(index===0&&bill.start_date){
          const firstBillMonth=monthStart(new Date(bill.start_date+"T12:00:00"));
          for(let offset=0;offset<120;offset++){
            const pastMonth=new Date(firstBillMonth.getFullYear(),firstBillMonth.getMonth()+offset,1);
            if(pastMonth>=month)break;
            const pastDue=recurringDueDate(bill,pastMonth);if(!pastDue)continue;
            const pastOverride=cashflowData.overrides.find(x=>x.source_type==="Conta recorrente"&&x.source_id===bill.id&&x.due_on===pastDue);
            const pastPaid=cashflowData.occurrences.filter(x=>x.recurring_bill_id===bill.id&&x.due_on===pastDue&&(x.status==="paid"||!!x.paid_on)).reduce((sum,x)=>sum+Number(x.amount),0);
            const pastOutstanding=Math.max(0,Number(pastOverride?.amount??bill.amount)-pastPaid);
            if(pastOutstanding>0.009){recurring+=pastOutstanding;details.push({id:"bill-"+bill.id+"-"+pastDue,title:bill.description,dueOn:pastDue,amount:pastOutstanding,kind:"Conta recorrente em atraso"});}
          }
        }
        const due=recurringDueDate(bill,month);
        if(!due)continue;
        const override=cashflowData.overrides.find(x=>x.source_type==="Conta recorrente"&&x.source_id===bill.id&&x.due_on===due);
        const matchedPending=cashflowData.transactions.find(x=>x.kind==="expense"&&(x.payment_status==="pending"||x.payment_status==="partial")&&(x.due_on||x.occurred_on)===due&&normalizeImportText(x.description).includes(normalizeImportText(bill.description)));
        if(matchedPending)consumedPendingIds.add(matchedPending.id);
        const scheduled=Number(override?.amount??matchedPending?.amount??bill.amount);
        const paidOccurrences=cashflowData.occurrences.filter(x=>x.recurring_bill_id===bill.id&&x.due_on===due&&(x.status==="paid"||!!x.paid_on)).reduce((sum,x)=>sum+Number(x.amount),0);
        const matchedHistory=matchedPending?(transactionPaymentMap.get(matchedPending.id)??[]):[];
        const matchedPaid=matchedPending?(matchedHistory.length?matchedHistory.reduce((sum,p)=>sum+p.amount,0):Number(matchedPending.paid_amount??0)):0;
        const paid=paidOccurrences+matchedPaid;
        const amount=Math.max(0,scheduled-paid);if(amount<=0.009)continue;recurring+=amount;
        details.push({id:"bill-"+bill.id+"-"+due,title:bill.description,dueOn:due,amount,kind:paid>0?"Conta recorrente · parcial":"Conta recorrente"});
      }
      for(const debt of cashflowData.debts){
        const amount=Number(debt.monthly_amount??0),day=debt.due_day;
        if(amount<=0||!day)continue;
        if(index===0&&debt.start_date){
          const firstDebtMonth=monthStart(new Date(debt.start_date+"T12:00:00"));
          for(let offset=0;offset<120;offset++){
            const pastMonth=new Date(firstDebtMonth.getFullYear(),firstDebtMonth.getMonth()+offset,1);
            if(pastMonth>=month)break;
            const pastDue=isoDate(new Date(pastMonth.getFullYear(),pastMonth.getMonth(),Math.min(day,new Date(pastMonth.getFullYear(),pastMonth.getMonth()+1,0).getDate())));
            if(pastDue<debt.start_date||(debt.end_date&&pastDue>debt.end_date))continue;
            const pastStart=isoDate(pastMonth),pastEnd=isoDate(new Date(pastMonth.getFullYear(),pastMonth.getMonth()+1,1));
            const pastPaid=cashflowData.debtPayments.filter(x=>x.debt_id===debt.id&&(x.due_on||x.paid_on)>=pastStart&&(x.due_on||x.paid_on)<pastEnd).reduce((sum,x)=>sum+Number(x.amount),0);
            const pastOutstanding=Math.max(0,amount-pastPaid);
            if(pastOutstanding>0.009){debtsTotal+=pastOutstanding;details.push({id:"debt-"+debt.id+"-"+pastDue,title:debt.creditor+" · "+debt.description,dueOn:pastDue,amount:pastOutstanding,kind:"Parcela de dívida em atraso"});}
          }
        }
        const due=isoDate(new Date(month.getFullYear(),month.getMonth(),Math.min(day,new Date(month.getFullYear(),month.getMonth()+1,0).getDate())));
        if(debt.start_date&&due<debt.start_date)continue;
        if(debt.end_date&&due>debt.end_date)continue;
        const paid=cashflowData.debtPayments.filter(x=>x.debt_id===debt.id&&(x.due_on||x.paid_on)>=start&&(x.due_on||x.paid_on)<end).reduce((sum,x)=>sum+Number(x.amount),0);
        const remaining=Math.max(0,amount-paid);
        if(remaining>0.009){debtsTotal+=remaining;details.push({id:"debt-"+debt.id+"-"+due,title:debt.creditor+" · "+debt.description,dueOn:due,amount:remaining,kind:"Parcela de dívida"});}
      }
      for(const tx of cashflowData.transactions.filter(x=>x.kind==="expense"&&(x.payment_status==="pending"||x.payment_status==="partial"))){
        if(consumedPendingIds.has(tx.id))continue;
        const due=tx.due_on||tx.occurred_on;
        const overdue=due<start;
        if((overdue&&index!==0)||(!overdue&&due>=end))continue;
        const history=transactionPaymentMap.get(tx.id)??[];
        const paid=history.reduce((sum,p)=>sum+p.amount,0)||Number(tx.paid_amount??0);
        const outstanding=Math.max(0,Number(tx.amount)-paid);
        if(outstanding<=0.009)continue;
        pendingExpenses+=outstanding;
        details.push({id:"transaction-"+tx.id,title:tx.description,dueOn:due,amount:outstanding,kind:overdue?"Despesa avulsa em atraso":"Despesa avulsa pendente"});
      }
      for(const invoice of cashflowData.invoices){
        const overdue=invoice.due_on<start;
        if(overdue&&index!==0)continue;
        if(!overdue&&(invoice.due_on<start||invoice.due_on>=end))continue;
        const outstanding=Math.max(0,Number(invoice.original_amount)+(invoiceChargeMap.get(invoice.id)??0)-(invoicePaymentMap.get(invoice.id)??0));
        if(outstanding<=0)continue;
        invoicesTotal+=outstanding;
        details.push({id:"invoice-"+invoice.id,title:cardNames.get(invoice.credit_card_id)??"Cartão de crédito",dueOn:invoice.due_on,amount:outstanding,kind:overdue?"Fatura em atraso":"Fatura de cartão"});
      }
      details.sort((a,b)=>a.dueOn.localeCompare(b.dueOn));
      const projectedOutflow=recurring+debtsTotal+invoicesTotal+pendingExpenses;
      return {month,income,expenses,recurring,debts:debtsTotal,invoices:invoicesTotal,pendingExpenses,projectedOutflow,result:income-expenses-projectedOutflow,details};
    });
  },[cashflowData,selectedMonth]);
  const monthTransactions = useMemo(() => transactions.filter((t) => t.occurred_on>=isoDate(selectedMonth) && t.occurred_on<isoDate(new Date(selectedMonth.getFullYear(),selectedMonth.getMonth()+1,1))),[transactions,selectedMonth]);
  const income = monthTransactions.filter((t)=>t.kind==="income").reduce((s,t)=>s+Number(t.amount),0);
  const expenses = monthTransactions.filter((t)=>t.kind==="expense").reduce((s,t)=>s+Number(t.amount),0);
  const balance = income-expenses;
  const debtBalance = debts.reduce((s,d)=>s+Number(d.current_balance??0),0);
  const monthlyDebtPayments = debts.reduce((s,d)=>s+Number(d.monthly_amount??0),0);
  const outstandingInvoices = invoices.reduce((s,i)=>s+i.outstanding,0);
  const categoryMap = new Map(categories.map((c)=>[c.id,c.name]));
  const recentTransactions = [...transactions].sort((a,b)=>b.occurred_on.localeCompare(a.occurred_on)).slice(0,7);
  const overviewTransactions = overviewFilter==="recent" ? recentTransactions : monthTransactions.filter(t=>overviewFilter==="all"||t.kind===overviewFilter).sort((a,b)=>b.occurred_on.localeCompare(a.occurred_on));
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
    setTransactionCategory(""); setTransactionNotes(""); setTransactionAccount(""); setTransactionDueOn(isoDate(new Date())); setTransactionPaymentStatus("pending"); setTransactionPaidAmount("0");
  };
  const openNewTransaction = () => { resetTransactionForm(); setShowTransactionForm(true); };
  const openEditTransaction = (t: Transaction & { notes?: string | null }) => {
    setEditingTransactionId(t.id); setTransactionKind(t.kind === "income" ? "income" : "expense");
    setTransactionDescription(t.description); setTransactionAmount(String(t.amount));
    setTransactionDate(t.occurred_on); setTransactionCategory(t.category_id ?? ""); setTransactionAccount((t as any).account_id ?? "");
    setTransactionNotes(t.notes ?? ""); setTransactionDueOn(t.due_on ?? t.occurred_on); setTransactionPaymentStatus(t.payment_status ?? "paid"); setTransactionPaidAmount(String(t.paid_amount ?? (t.payment_status==="pending"?0:t.amount))); setShowTransactionForm(true);
  };
  const refreshTransactions = async () => {
    if (!client || !family?.id) return;
    const from = new Date(selectedMonth.getFullYear(), selectedMonth.getMonth()-5, 1);
    const until = new Date(selectedMonth.getFullYear(), selectedMonth.getMonth()+1, 1);
    const { data, error: refreshError } = await client.from("transactions")
      .select("id,kind,description,amount,occurred_on,category_id,notes,due_on,payment_status,paid_amount,account_id")
      .eq("family_id", family.id).gte("occurred_on", isoDate(from)).lt("occurred_on", isoDate(until))
      .order("occurred_on", { ascending: false });
    if (refreshError) throw refreshError;
    setTransactions((data ?? []) as Transaction[]);
  };
  const saveTransaction = async (event: FormEvent) => {
    event.preventDefault();
    if (!client || !family?.id) return;
    const amount = Number(transactionAmount.replace(",", "."));
    const paidAmount = transactionPaymentStatus === "paid" ? amount : transactionPaymentStatus === "pending" ? 0 : Number(transactionPaidAmount.replace(",", "."));
    if (!transactionDescription.trim() || !Number.isFinite(amount) || amount <= 0 || !transactionDate || (transactionKind==="expense" && (!transactionDueOn || !Number.isFinite(paidAmount) || paidAmount<0 || paidAmount>amount))) { setError("Confira descrição, valor, datas e valor já pago da despesa."); return; }
    setBusy(true); setError(""); setMessage("");
    const invoiceLink=editingTransactionId?await client.from("credit_card_invoice_payments").select("id").eq("transaction_id",editingTransactionId).eq("family_id",family.id).maybeSingle():{data:null,error:null};
    if(invoiceLink.error){setError(invoiceLink.error.message);setBusy(false);return;}
    const payload = {
      family_id: family.id, kind: invoiceLink.data ? "expense" : transactionKind, description: transactionDescription.trim(),
      amount, occurred_on: transactionDate, category_id: transactionCategory || null, account_id: transactionAccount || null,
      due_on: transactionKind==="expense" ? transactionDueOn : null,
      payment_status: transactionKind==="expense" && !invoiceLink.data ? transactionPaymentStatus : "paid",
      paid_amount: transactionKind==="expense" && !invoiceLink.data ? paidAmount : amount,
      notes: invoiceLink.data?"Pagamento de fatura de cartão":(transactionNotes.trim() || null), created_by: session.user.id
    };
    const result = editingTransactionId
      ? await client.from("transactions").update(payload).eq("id", editingTransactionId).eq("family_id", family.id)
      : await client.from("transactions").insert(payload);
    if (result.error) setError(result.error.message);
    else {
      try {
        if(editingTransactionId){
          const [invoiceUpdate,recurringUpdate]=await Promise.all([
            client.from("credit_card_invoice_payments").update({amount,paid_on:transactionDate,account_id:transactionAccount||null}).eq("transaction_id",editingTransactionId).eq("family_id",family.id),
            client.from("recurring_bill_occurrences").update({amount,paid_on:transactionDate}).eq("transaction_id",editingTransactionId).eq("family_id",family.id)
          ]);
          if(invoiceUpdate.error)throw invoiceUpdate.error;if(recurringUpdate.error)throw recurringUpdate.error;
          await refreshLinkedFinancialViews();
        } else await refreshLinkedFinancialViews();
        setMessage(editingTransactionId ? "Lançamento e pagamento vinculado atualizados." : "Lançamento cadastrado."); resetTransactionForm();
      } catch (e) { setError(e instanceof Error ? e.message : "Lançamento salvo, mas não foi possível sincronizar os vínculos financeiros."); }
    }
    setBusy(false);
  };
  const refreshLinkedFinancialViews=async()=>{await Promise.all([refreshTransactions(),refreshRecurringData(),refreshCardData(),refreshCashflowData(),refreshReportData(),refreshAlertsData(),refreshBudgetData()]);};
  const removeTransaction = async (id: string) => {
    if (!client || !family?.id || !window.confirm("Excluir este lançamento? Se estiver vinculado a uma conta recorrente ou fatura, o pagamento relacionado também será removido.")) return;
    setBusy(true); setError(""); setMessage("");
    const { error: deleteError } = await client.from("transactions").delete().eq("id", id).eq("family_id", family.id);
    if (deleteError) setError(deleteError.message);
    else { try { await refreshLinkedFinancialViews(); setMessage("Lançamento e vínculo de pagamento excluídos. Saldos atualizados."); } catch (e) { setError(e instanceof Error ? e.message : "Lançamento excluído, mas não foi possível atualizar todos os módulos."); } }
    setBusy(false);
  };
  const removeInvoicePayment=async(payment:InvoicePaymentView)=>{if(!client||!family?.id||!window.confirm("Excluir este pagamento da fatura? O saldo em aberto será recalculado em todas as telas."))return;setBusy(true);setError("");setMessage("");const result=payment.transaction_id?await client.from("transactions").delete().eq("id",payment.transaction_id).eq("family_id",family.id):await client.from("credit_card_invoice_payments").delete().eq("id",payment.id).eq("family_id",family.id);if(result.error)setError(result.error.message);else{try{await refreshLinkedFinancialViews();setMessage("Pagamento excluído e saldo da fatura recalculado.");}catch(e){setError(e instanceof Error?e.message:"Pagamento excluído, mas houve falha ao atualizar as telas.");}}setBusy(false);};

  const refreshCashflowData=async()=>{
    if(!client||!family?.id)return;
    setCashflowLoading(true);setCashflowError("");
    try{
      const [tx,dr,dp,inv,card,bill,occ,overrideResult,transactionPaymentResult]=await Promise.all([
        client.from("transactions").select("id,kind,description,amount,occurred_on,due_on,payment_status,paid_amount").eq("family_id",family.id),
        client.from("debts").select("id,creditor,description,monthly_amount,due_day,start_date,end_date").eq("family_id",family.id).eq("active",true),
        client.from("debt_payments").select("debt_id,amount,paid_on,due_on,notes").eq("family_id",family.id),
        client.from("credit_card_invoices").select("id,credit_card_id,original_amount,due_on").eq("family_id",family.id),
        client.from("credit_cards").select("id,name").eq("family_id",family.id),
        client.from("recurring_bills").select("id,description,amount,due_day,category_id,account_id,active,start_date,end_date,frequency,notes,accumulate_future_installments").eq("family_id",family.id).eq("active",true),
        client.from("recurring_bill_occurrences").select("recurring_bill_id,due_on,amount,status,paid_on").eq("family_id",family.id),
        client.from("payable_installment_overrides").select("source_type,source_id,due_on,amount").eq("family_id",family.id),
        client.from("transaction_payments").select("transaction_id,amount,paid_on").eq("family_id",family.id)
      ]);
      const failed=[tx,dr,dp,inv,card,bill,occ,overrideResult,transactionPaymentResult].find(x=>x.error);
      if(failed?.error)throw failed.error;
      const invoices=(inv.data??[]) as CashflowSource["invoices"];
      const ids=invoices.map(x=>x.id);
      let charges:CashflowSource["charges"]=[],invoicePayments:CashflowSource["invoicePayments"]=[];
      if(ids.length){
        const [cr,pr]=await Promise.all([
          client.from("invoice_charges").select("invoice_id,amount").in("invoice_id",ids),
          client.from("credit_card_invoice_payments").select("id,invoice_id,amount,paid_on,transaction_id").eq("family_id",family.id).in("invoice_id",ids)
        ]);
        if(cr.error)throw cr.error;if(pr.error)throw pr.error;
        charges=(cr.data??[]) as CashflowSource["charges"];
        invoicePayments=(pr.data??[]) as CashflowSource["invoicePayments"];
      }
      setCashflowData({
        transactions:(tx.data??[]) as CashflowSource["transactions"],
        debts:(dr.data??[]) as CashflowSource["debts"],
        debtPayments:(dp.data??[]) as CashflowSource["debtPayments"],
        invoices,cards:(card.data??[]) as CashflowSource["cards"],charges,invoicePayments,
        bills:(bill.data??[]) as RecurringBill[],
        occurrences:(occ.data??[]) as CashflowSource["occurrences"],
        overrides:(overrideResult.data??[]) as CashflowSource["overrides"],
        transactionPayments:(transactionPaymentResult.data??[]) as CashflowSource["transactionPayments"]
      });
    }catch(e){setCashflowError(e instanceof Error?e.message:"Não foi possível montar a previsão financeira.");}
    finally{setCashflowLoading(false);}
  };
  useEffect(()=>{if(activeView==="cashflow")void refreshCashflowData();},[activeView,selectedMonth,family?.id]);
  const refreshRecurringData=async()=>{
    if(!client||!family?.id)return;
    const start=isoDate(selectedMonth);
    const end=isoDate(new Date(selectedMonth.getFullYear(),selectedMonth.getMonth()+1,1));
    const [billsResult,occurrencesResult,overrideResult]=await Promise.all([
      client.from("recurring_bills").select("id,description,amount,due_day,category_id,account_id,active,start_date,end_date,frequency,notes,accumulate_future_installments").eq("family_id",family.id).order("active",{ascending:false}).order("description"),
      client.from("recurring_bill_occurrences").select("id,recurring_bill_id,due_on,amount,paid_on,notes,transaction_id").eq("family_id",family.id).gte("due_on",start).lt("due_on",end),
      client.from("payable_installment_overrides").select("source_id,due_on,amount").eq("family_id",family.id).eq("source_type","Conta recorrente").gte("due_on",start).lt("due_on",end)
    ]);
    if(billsResult.error)throw billsResult.error;if(occurrencesResult.error)throw occurrencesResult.error;if(overrideResult.error)throw overrideResult.error;
    setRecurringBills((billsResult.data??[]) as RecurringBill[]);
    setRecurringOccurrences((occurrencesResult.data??[]) as RecurringOccurrence[]);
    setRecurringInstallmentOverrides((overrideResult.data??[]) as Array<{source_id:string;due_on:string;amount:number|string}>);
  };
  useEffect(()=>{if(activeView==="recurring")void refreshRecurringData().catch(e=>setError(e.message));},[activeView,selectedMonth,family?.id]);
  const refreshPayablesData=async()=>{
    if(!client||!family?.id)return;
    setPayablesLoading(true);setPayablesError("");
    try{
      const [debtResult,debtPaymentResult,invoiceResult,cardResult,billResult,occurrenceResult,transactionResult,invoiceLinkedResult,recurringLinkedResult,overrideResult,transactionPaymentResult]=await Promise.all([
        client.from("debts").select("id,creditor,description,original_amount,current_balance,monthly_amount,due_day,start_date,end_date,active").eq("family_id",family.id),
        client.from("debt_payments").select("debt_id,amount,paid_on,due_on").eq("family_id",family.id),
        client.from("credit_card_invoices").select("id,credit_card_id,original_amount,due_on").eq("family_id",family.id),
        client.from("credit_cards").select("id,name").eq("family_id",family.id),
        client.from("recurring_bills").select("id,description,amount,due_day,active,start_date,end_date,frequency,accumulate_future_installments").eq("family_id",family.id),
        client.from("recurring_bill_occurrences").select("recurring_bill_id,due_on,amount,paid_on,transaction_id").eq("family_id",family.id),
        client.from("transactions").select("id,kind,description,amount,occurred_on,due_on,payment_status,paid_amount").eq("family_id",family.id).eq("kind","expense"),
        client.from("credit_card_invoice_payments").select("transaction_id").eq("family_id",family.id).not("transaction_id","is",null),
        client.from("recurring_bill_occurrences").select("transaction_id").eq("family_id",family.id).not("transaction_id","is",null),
        client.from("payable_installment_overrides").select("source_type,source_id,due_on,amount").eq("family_id",family.id),
        client.from("transaction_payments").select("transaction_id,amount,paid_on").eq("family_id",family.id)
      ]);
      const failed=[debtResult,debtPaymentResult,invoiceResult,cardResult,billResult,occurrenceResult,transactionResult,invoiceLinkedResult,recurringLinkedResult,overrideResult,transactionPaymentResult].find(x=>x.error);
      if(failed?.error)throw failed.error;
      const rows:PayableItem[]=[];const today=new Date();const currentMonth=monthStart(today);
      const debtPaid=new Map<string,number>();
      (debtPaymentResult.data??[]).forEach(p=>{const allocationDate=p.due_on||p.paid_on;const key=p.debt_id+"|"+allocationDate.slice(0,7);debtPaid.set(key,(debtPaid.get(key)??0)+Number(p.amount));});
      for(const debt of debtResult.data??[]){
        if(!debt.start_date||!debt.due_day||!debt.monthly_amount||Number(debt.monthly_amount)<=0)continue;
        const start=new Date(debt.start_date+"T12:00:00");const earliest=new Date(Math.max(start.getTime(),new Date(currentMonth.getFullYear()-10,currentMonth.getMonth(),1).getTime()));
        const lastDebtMonth=debt.end_date?new Date(Number(debt.end_date.slice(0,4)),Number(debt.end_date.slice(5,7))-1,1):new Date(currentMonth.getFullYear(),currentMonth.getMonth()+12,1);
        for(let offset=0;offset<133;offset++){
          const month=new Date(earliest.getFullYear(),earliest.getMonth()+offset,1);
          if(month>lastDebtMonth)break;
          if(!debt.active&&month>currentMonth)break;
          const dueOn=isoDate(new Date(month.getFullYear(),month.getMonth(),Math.min(Number(debt.due_day),new Date(month.getFullYear(),month.getMonth()+1,0).getDate())));
          if(dueOn<debt.start_date||(debt.end_date&&dueOn>debt.end_date))continue;
          const total=Number(debt.monthly_amount);const paid=debtPaid.get(debt.id+"|"+dueOn.slice(0,7))??0;const outstanding=Math.max(0,total-paid);
          const paymentEvents=(debtPaymentResult.data??[]).filter(p=>p.debt_id===debt.id&&(p.due_on||p.paid_on).slice(0,7)===dueOn.slice(0,7)).map(p=>({paidOn:p.paid_on,amount:Number(p.amount)}));
           rows.push({id:"debt-"+debt.id+"-"+dueOn,groupId:"debt-"+debt.id,title:(debt.creditor||"Credor")+" · "+(debt.description||"Parcela"),source:"Empréstimo",sourceId:debt.id,dueOn,total,paid,outstanding,status:outstanding<=0.009?"paid":"open",debtInfo:{originalAmount:debt.original_amount==null?null:Number(debt.original_amount),currentBalance:debt.current_balance==null?null:Number(debt.current_balance),monthlyAmount:debt.monthly_amount==null?null:Number(debt.monthly_amount),dueDay:debt.due_day==null?null:Number(debt.due_day),endDate:debt.end_date??null},paymentEvents});
        }
      }
      const cards=new Map((cardResult.data??[]).map(c=>[c.id,c.name]));const invoiceRows=invoiceResult.data??[];const invoiceIds=invoiceRows.map(i=>i.id);
      let charges:Array<{invoice_id:string;amount:number|string}>=[];let payments:Array<{invoice_id:string;amount:number|string;paid_on:string}>=[];
      if(invoiceIds.length){
        const [chargeResult,paymentResult]=await Promise.all([
          client.from("invoice_charges").select("invoice_id,amount").eq("family_id",family.id).in("invoice_id",invoiceIds),
          client.from("credit_card_invoice_payments").select("invoice_id,amount,paid_on").eq("family_id",family.id).in("invoice_id",invoiceIds)
        ]);
        if(chargeResult.error)throw chargeResult.error;if(paymentResult.error)throw paymentResult.error;charges=chargeResult.data??[];payments=paymentResult.data??[];
      }
      for(const invoice of invoiceRows){
        const total=Number(invoice.original_amount)+charges.filter(c=>c.invoice_id===invoice.id).reduce((sum,c)=>sum+Number(c.amount),0);
        const paid=payments.filter(p=>p.invoice_id===invoice.id).reduce((sum,p)=>sum+Number(p.amount),0);const outstanding=Math.max(0,total-paid);
        const paymentEvents=payments.filter(p=>p.invoice_id===invoice.id).map(p=>({paidOn:p.paid_on,amount:Number(p.amount)}));
         rows.push({id:"invoice-"+invoice.id,groupId:"card-"+invoice.credit_card_id,title:(cards.get(invoice.credit_card_id)||"Cartão"),source:"Fatura de cartão",sourceId:invoice.id,dueOn:invoice.due_on,total,paid,outstanding,status:outstanding<=0.009?"paid":"open",paymentEvents});
      }
      const linkedTransactionIds=new Set([...(invoiceLinkedResult.data??[]).map(x=>x.transaction_id),...(recurringLinkedResult.data??[]).map(x=>x.transaction_id)].filter(Boolean));
      for(const expense of transactionResult.data??[]){if(linkedTransactionIds.has(expense.id))continue;const total=Number(expense.amount);const paymentHistory=(transactionPaymentResult.data??[]).filter(p=>p.transaction_id===expense.id);const historyPaid=paymentHistory.reduce((sum,p)=>sum+Number(p.amount),0);const recordedPaid=Math.max(Number(expense.paid_amount??0),historyPaid);const paid=expense.payment_status==="paid"?total:Math.min(total,Math.max(0,recordedPaid));const outstanding=Math.max(0,total-paid);const dueOn=expense.due_on||expense.occurred_on;let paymentEvents=paymentHistory.map(p=>({paidOn:p.paid_on,amount:Number(p.amount)}));if(!paymentEvents.length&&paid>0&&expense.payment_status==="paid")paymentEvents=[{paidOn:expense.occurred_on,amount:paid}];rows.push({id:"transaction-"+expense.id,groupId:"transaction-"+expense.id,title:expense.description,source:"Despesa avulsa",sourceId:expense.id,dueOn,total,paid,outstanding,status:outstanding<=0.009?"paid":"open",paymentEvents});}
      const occurrenceMap=new Map<string,number>();
      (occurrenceResult.data??[]).filter(o=>o.paid_on).forEach(o=>{const key=o.recurring_bill_id+"|"+o.due_on.slice(0,7);occurrenceMap.set(key,(occurrenceMap.get(key)??0)+Number(o.amount));});
      for(const bill of billResult.data??[]){
        if(!bill.start_date)continue;
        const start=new Date(bill.start_date+"T12:00:00");const earliest=new Date(Math.max(start.getTime(),new Date(currentMonth.getFullYear()-10,currentMonth.getMonth(),1).getTime()));
        for(let offset=0;offset<133;offset++){
          const month=new Date(earliest.getFullYear(),earliest.getMonth()+offset,1);if(month>new Date(currentMonth.getFullYear(),currentMonth.getMonth()+12,1))break;
          if(!bill.active&&month>currentMonth)break;
          const dueOn=recurringDueDate(bill as RecurringBill,month);if(!dueOn)continue;
          const total=Number(bill.amount);const paid=occurrenceMap.get(bill.id+"|"+dueOn.slice(0,7))??0;const outstanding=Math.max(0,total-paid);
          const paymentEvents=(occurrenceResult.data??[]).filter(o=>o.recurring_bill_id===bill.id&&o.due_on.slice(0,7)===dueOn.slice(0,7)&&o.paid_on).map(o=>({paidOn:o.paid_on,amount:Number(o.amount)}));
           rows.push({id:"bill-"+bill.id+"-"+dueOn,groupId:"bill-"+bill.id,title:bill.description,source:"Conta recorrente",sourceId:bill.id,dueOn,total,paid,outstanding,status:outstanding<=0.009?"paid":"open",accumulateFuture:Boolean(bill.accumulate_future_installments),paymentEvents});
        }
      }
      for(const row of rows){const override=(overrideResult.data??[]).find(o=>o.source_type===row.source&&o.source_id===row.sourceId&&o.due_on===row.dueOn);if(override){row.total=Number(override.amount);row.paid=Math.min(row.total,row.paid);row.outstanding=Math.max(0,row.total-row.paid);row.status=row.outstanding<=0.009?"paid":"open";}else if(row.source==="Empréstimo"||row.source==="Conta recorrente"){row.paid=Math.min(row.total,row.paid);row.outstanding=Math.max(0,row.total-row.paid);row.status=row.outstanding<=0.009?"paid":"open";}}
      rows.sort((a,b)=>a.dueOn.localeCompare(b.dueOn)||a.title.localeCompare(b.title));setPayables(rows);
    }catch(e){setPayablesError(e instanceof Error?e.message:"Não foi possível consolidar as contas a pagar.");}
    finally{setPayablesLoading(false);}
  };
  useEffect(()=>{if(activeView==="payables")void refreshPayablesData();},[activeView,selectedMonth,family?.id]);
  const paidMonthKey=isoDate(selectedMonth).slice(0,7);
   const paidInSelectedMonth=(p:PayableItem)=>p.paymentEvents.filter(event=>event.paidOn.slice(0,7)===paidMonthKey).reduce((sum,event)=>sum+event.amount,0);
   const filteredPayables=payables.filter(p=>payablesFilter==="open"?p.status==="open":payablesFilter==="month"?p.dueOn.slice(0,7)===paidMonthKey:payablesFilter==="due-month-open"?p.status==="open"&&p.dueOn.slice(0,7)===paidMonthKey:payablesFilter==="overdue"?p.status==="open"&&p.dueOn<isoDate(new Date()):payablesFilter==="paid-month"?paidInSelectedMonth(p)>0:payablesFilter==="paid"?p.status==="paid":true);
  const currentPayablesMonth=isoDate(monthStart(new Date())).slice(0,7);
  const groupedPayables=Array.from(filteredPayables.reduce((map,item)=>{
    const allItems=payables.filter(p=>p.groupId===item.groupId);
    const summaryItems=["overdue","due-month-open","paid-month"].includes(payablesFilter)?filteredPayables.filter(p=>p.groupId===item.groupId):allItems;
    const current=map.get(item.groupId);
    if(current){current.items.push(item);}
    else map.set(item.groupId,{
      id:item.groupId,title:item.title,source:item.source,items:[item],
      openCurrentAndPast:summaryItems.filter(p=>p.dueOn.slice(0,7)<=currentPayablesMonth).reduce((sum,p)=>sum+p.outstanding,0),
      paid:summaryItems.reduce((sum,p)=>sum+p.paid,0),
      outstanding:summaryItems.filter(p=>item.source!=="Conta recorrente"||p.accumulateFuture||p.dueOn.slice(0,7)<=currentPayablesMonth).reduce((sum,p)=>sum+p.outstanding,0)
    });
    return map;
  },new Map<string,{id:string;title:string;source:PayableItem["source"];items:PayableItem[];openCurrentAndPast:number;paid:number;outstanding:number}>()).values()).sort((a,b)=>a.title.localeCompare(b.title));
  const payableSections=[
    {id:"loans",title:"Empréstimos e financiamentos",groups:groupedPayables.filter(g=>g.source==="Empréstimo")},
    {id:"recurring",title:"Contas recorrentes",groups:groupedPayables.filter(g=>g.source==="Conta recorrente")},
    {id:"expenses",title:"Despesas",subtitle:"Inclui despesas avulsas e faturas de cartão",groups:groupedPayables.filter(g=>g.source==="Despesa avulsa"||g.source==="Fatura de cartão")}
  ].filter(section=>section.groups.length>0);
  const togglePayableGroup=(id:string)=>setExpandedPayableGroups(current=>({...current,[id]:!current[id]}));
  const openPayablePayment=(item:PayableItem)=>{setError("");setMessage("");setEditingPayable(null);setPayingPayable(item);setPayablePaymentAmount(item.outstanding.toFixed(2));setPayablePaymentDate(isoDate(new Date()));setPayablePaymentAccount("");setPayablePaymentInterest("0");};
  const registerPayableInstallmentPayment=async(e:FormEvent)=>{e.preventDefault();if(!client||!family?.id||!payingPayable)return;const item=payingPayable;const amount=Number(payablePaymentAmount.replace(",","."));const interest=Number(payablePaymentInterest.replace(",","."));if(!Number.isFinite(amount)||amount<=0||amount>item.outstanding+0.009||!payablePaymentDate||!Number.isFinite(interest)||interest<0||(item.source==="Empréstimo"&&interest>amount)){setError("Informe valor e data válidos. O pagamento não pode superar o saldo da parcela.");return;}setBusy(true);setError("");setMessage("");try{
if(item.source==="Empréstimo"){const dr=await client.from("debts").select("id,current_balance").eq("id",item.sourceId).eq("family_id",family.id).single();if(dr.error)throw dr.error;const principal=amount-interest;const balance=Number(dr.data.current_balance??0);if(principal>balance+0.009)throw new Error("A amortização não pode superar o saldo devedor atual.");const ins=await client.from("debt_payments").insert({family_id:family.id,debt_id:item.sourceId,account_id:payablePaymentAccount||null,amount,principal_amount:principal,interest_amount:interest,paid_on:payablePaymentDate,due_on:item.dueOn,notes:"Pagamento lançado pela Central de Contas a Pagar"});if(ins.error)throw ins.error;const upd=await client.from("debts").update({current_balance:Math.max(0,balance-principal)}).eq("id",item.sourceId).eq("family_id",family.id);if(upd.error)throw upd.error;
}else if(item.source==="Fatura de cartão"){const ir=await client.from("credit_card_invoices").select("id,credit_card_id,reference_month").eq("id",item.sourceId).eq("family_id",family.id).single();if(ir.error)throw ir.error;const card=cards.find(c=>c.id===ir.data.credit_card_id);const tx=await client.from("transactions").insert({family_id:family.id,account_id:payablePaymentAccount||card?.account_id||null,category_id:null,kind:"expense",description:"Pagamento fatura "+(card?.name??"cartão")+" · "+ir.data.reference_month.slice(0,7),amount,occurred_on:payablePaymentDate,competence_month:ir.data.reference_month.slice(0,7)+"-01",notes:"Pagamento de fatura de cartão",created_by:session.user.id}).select("id").single();if(tx.error)throw tx.error;const ins=await client.from("credit_card_invoice_payments").insert({family_id:family.id,invoice_id:item.sourceId,amount,paid_on:payablePaymentDate,account_id:payablePaymentAccount||card?.account_id||null,transaction_id:tx.data.id});if(ins.error){await client.from("transactions").delete().eq("id",tx.data.id).eq("family_id",family.id);throw ins.error;}
}else if(item.source==="Conta recorrente"){const br=await client.from("recurring_bills").select("id,description,category_id,account_id").eq("id",item.sourceId).eq("family_id",family.id).single();if(br.error)throw br.error;const bill=br.data;const tx=await client.from("transactions").insert({family_id:family.id,account_id:payablePaymentAccount||bill.account_id,category_id:bill.category_id,kind:"expense",description:bill.description,amount,occurred_on:payablePaymentDate,competence_month:item.dueOn.slice(0,7)+"-01",notes:"Pagamento de conta recorrente · vencimento "+item.dueOn,created_by:session.user.id}).select("id").single();if(tx.error)throw tx.error;const ins=await client.from("recurring_bill_occurrences").insert({family_id:family.id,recurring_bill_id:item.sourceId,transaction_id:tx.data.id,due_on:item.dueOn,amount,paid_on:payablePaymentDate});if(ins.error){await client.from("transactions").delete().eq("id",tx.data.id).eq("family_id",family.id);throw ins.error;}
}else{const tr=await client.from("transactions").select("id,amount,paid_amount,payment_status").eq("id",item.sourceId).eq("family_id",family.id).single();if(tr.error)throw tr.error;const previous=Number(tr.data.paid_amount??0);const nextPaid=Math.min(Number(tr.data.amount),previous+amount);const hist=await client.from("transaction_payments").insert({family_id:family.id,transaction_id:item.sourceId,account_id:payablePaymentAccount||null,amount,paid_on:payablePaymentDate,notes:"Pagamento lançado pela Central de Contas a Pagar"});if(hist.error)throw hist.error;const upd=await client.from("transactions").update({paid_amount:nextPaid,payment_status:nextPaid>=Number(tr.data.amount)-0.009?"paid":"partial"}).eq("id",item.sourceId).eq("family_id",family.id);if(upd.error){await client.from("transaction_payments").delete().eq("family_id",family.id).eq("transaction_id",item.sourceId).eq("paid_on",payablePaymentDate).eq("amount",amount);throw upd.error;}}
await refreshLinkedFinancialViews();await refreshDebtData();await refreshPayablesData();setPayingPayable(null);returnToPayableRow(item.id);setMessage("Pagamento da parcela registrado com a data informada.");
}catch(err){setError(err instanceof Error?err.message:"Não foi possível registrar o pagamento.");}finally{setBusy(false);}};
  const savePayableInstallment=async(e:FormEvent)=>{e.preventDefault();if(!client||!family?.id||!editingPayable)return;const amount=Number(payableEditAmount.replace(",","."));const installmentDueOn=editingPayable.dueOn;if(!Number.isFinite(amount)||amount<editingPayable.paid||amount<0||!installmentDueOn||payableEditDueOn!==installmentDueOn){setError("O valor da parcela deve ser válido e não pode ser menor que o total já pago. Selecione novamente a competência.");return;}setBusy(true);setError("");setMessage("");try{const keyQuery=()=>client.from("payable_installment_overrides").select("id").eq("family_id",family.id).eq("source_type",editingPayable.source).eq("source_id",editingPayable.sourceId).eq("due_on",installmentDueOn);const existing=await keyQuery();if(existing.error)throw existing.error;let result;if(existing.data?.length){result=await client.from("payable_installment_overrides").update({amount,updated_at:new Date().toISOString()}).eq("family_id",family.id).eq("source_type",editingPayable.source).eq("source_id",editingPayable.sourceId).eq("due_on",installmentDueOn).select("id");}else{result=await client.from("payable_installment_overrides").insert({family_id:family.id,source_type:editingPayable.source,source_id:editingPayable.sourceId,due_on:installmentDueOn,amount}).select("id");}if(result.error)throw result.error;if(!result.data?.length)throw new Error("Nenhum registro individual foi atualizado. Confira as permissões e tente novamente.");const verify=await keyQuery();if(verify.error)throw verify.error;if(verify.data?.length!==1)throw new Error("A validação não confirmou um único ajuste para esta parcela.");setEditingPayable(null);await refreshPayablesData();returnToPayableRow(editingPayable.id);if(editingPayable.source==="Conta recorrente")await refreshRecurringData();setMessage("Somente a parcela selecionada foi atualizada. As demais competências foram preservadas.");}catch(e){setError(e instanceof Error?e.message:"Não foi possível atualizar esta parcela.");}finally{setBusy(false);}};
  const resetRecurringForm=()=>{setShowRecurringForm(false);setEditingRecurringId(null);setRecurringDescription("");setRecurringAmount("");setRecurringDueDay("5");setRecurringCategory("");setRecurringAccount("");setRecurringFrequency("monthly");setRecurringStartDate(isoDate(new Date()));setRecurringEndDate("");setRecurringNotes("");setRecurringAccumulateFuture(false);};
  const editRecurringBill=(b:RecurringBill)=>{setEditingRecurringId(b.id);setRecurringDescription(b.description);setRecurringAmount(String(b.amount));setRecurringDueDay(b.due_day==null?"":String(b.due_day));setRecurringCategory(b.category_id??"");setRecurringAccount(b.account_id??"");setRecurringFrequency(b.frequency);setRecurringStartDate(b.start_date);setRecurringEndDate(b.end_date??"");setRecurringNotes(b.notes??"");setRecurringAccumulateFuture(Boolean(b.accumulate_future_installments));setShowRecurringForm(true);};
  const saveRecurringBill=async(e:FormEvent)=>{
    e.preventDefault();if(!client||!family?.id)return;
    const amount=Number(recurringAmount.replace(",",".")),day=Number(recurringDueDay);
    if(!recurringDescription.trim()||!Number.isFinite(amount)||amount<=0||!Number.isInteger(day)||day<1||day>31||!recurringStartDate||(recurringEndDate&&recurringEndDate<recurringStartDate)){setError("Revise descrição, valor, vencimento e período da recorrência.");return;}
    const category=categories.find(c=>c.id===recurringCategory&&c.kind==="expense");
    if(recurringCategory&&!category){setError("Selecione uma categoria de despesa válida.");return;}
    setBusy(true);setError("");setMessage("");
    const payload={description:recurringDescription.trim(),amount,due_day:day,category_id:category?.id??null,account_id:recurringAccount||null,frequency:recurringFrequency,start_date:recurringStartDate,end_date:recurringEndDate||null,notes:recurringNotes.trim()||null,accumulate_future_installments:recurringAccumulateFuture};
    const result=editingRecurringId?await client.from("recurring_bills").update(payload).eq("id",editingRecurringId).eq("family_id",family.id):await client.from("recurring_bills").insert({family_id:family.id,...payload});
    if(result.error)setError(result.error.message);else{await refreshLinkedFinancialViews();resetRecurringForm();setMessage(editingRecurringId?"Conta recorrente atualizada.":"Conta recorrente cadastrada.");}
    setBusy(false);
  };
  const toggleRecurringBill=async(b:RecurringBill)=>{
    if(!client||!family?.id)return;setBusy(true);setError("");setMessage("");
    const r=await client.from("recurring_bills").update({active:!b.active}).eq("id",b.id).eq("family_id",family.id);
    if(r.error)setError(r.error.message);else{await refreshLinkedFinancialViews();setMessage(b.active?"Conta recorrente arquivada.":"Conta recorrente reativada.");}
    setBusy(false);
  };
  const markRecurringPaid=async(b:RecurringBill,dueOn:string)=>{
    if(!client||!family?.id)return;
    const amount=Number(recurringPayAmount.replace(",","."));
    const alreadyPaid=recurringOccurrences.filter(o=>o.recurring_bill_id===b.id&&o.due_on===dueOn).reduce((sum,o)=>sum+Number(o.amount),0);
    const remaining=Math.max(0,Number(b.amount)-alreadyPaid);
    if(!Number.isFinite(amount)||amount<=0||amount>remaining+0.009){setError("Informe um valor maior que zero e não superior ao saldo pendente.");return;}
    const paidOn=isoDate(new Date());
    setBusy(true);setError("");setMessage("");
    const tx=await client.from("transactions").insert({family_id:family.id,account_id:b.account_id,category_id:b.category_id,kind:"expense",description:b.description,amount,occurred_on:paidOn,competence_month:isoDate(selectedMonth),notes:"Pagamento parcial/total de conta recorrente · vencimento "+dueOn,created_by:session.user.id}).select("id").single();
    if(tx.error){setError(tx.error.message);setBusy(false);return;}
    const occurrence=await client.from("recurring_bill_occurrences").insert({family_id:family.id,recurring_bill_id:b.id,transaction_id:tx.data.id,due_on:dueOn,amount,paid_on:paidOn});
    if(occurrence.error){
      const rollback=await client.from("transactions").delete().eq("id",tx.data.id).eq("family_id",family.id);
      setError(rollback.error?"Não foi possível concluir o registro nem desfazer o lançamento criado. Confira as movimentações. "+occurrence.error.message:occurrence.error.message);
      setBusy(false);return;
    }
    await refreshLinkedFinancialViews();
    setRecurringPayBillId(null);setRecurringPayDueOn("");setRecurringPayAmount("");setMessage("Pagamento registrado e despesa lançada nas movimentações.");
    setBusy(false);
  };
  const refreshBudgetData=async()=>{
    if(!client||!family?.id)return;
    const {data,error}=await client.from("monthly_budgets").select("id,category_id,reference_month,planned_amount,notes").eq("family_id",family.id).eq("reference_month",isoDate(selectedMonth)).order("created_at");
    if(error)throw error;setBudgets((data??[]) as MonthlyBudget[]);
  };
  const resetBudgetForm=()=>{setShowBudgetForm(false);setEditingBudgetId(null);setBudgetCategory("");setBudgetAmount("");setBudgetNotes("");};
  const editBudget=(b:MonthlyBudget)=>{setEditingBudgetId(b.id);setBudgetCategory(b.category_id??"");setBudgetAmount(String(b.planned_amount));setBudgetNotes(b.notes??"");setShowBudgetForm(true);};
  const saveBudget=async(e:FormEvent)=>{
    e.preventDefault();if(!client||!family?.id)return;
    const amount=Number(budgetAmount.replace(",","."));const category=categories.find(x=>x.id===budgetCategory&&x.kind==="expense");
    if(!category||!Number.isFinite(amount)||amount<0){setError("Selecione uma categoria de despesa e informe um valor válido.");return;}
    setBusy(true);setError("");setMessage("");
    const payload={category_id:category.id,reference_month:isoDate(selectedMonth),planned_amount:amount,notes:budgetNotes.trim()||null};
    let result;
    if(editingBudgetId) result=await client.from("monthly_budgets").update(payload).eq("id",editingBudgetId).eq("family_id",family.id);
    else {
      const existing=await client.from("monthly_budgets").select("id").eq("family_id",family.id).eq("category_id",category.id).eq("reference_month",isoDate(selectedMonth)).maybeSingle();
      if(existing.error){setError(existing.error.message);setBusy(false);return;}
      result=existing.data?await client.from("monthly_budgets").update(payload).eq("id",existing.data.id).eq("family_id",family.id):await client.from("monthly_budgets").insert({family_id:family.id,...payload});
    }
    if(result.error)setError(result.error.code==="23505"?"Já existe um orçamento para esta categoria neste mês. Edite o registro existente.":result.error.message);
    else{await refreshBudgetData();resetBudgetForm();setMessage("Orçamento salvo.");}
    setBusy(false);
  };
  const deleteBudget=async(id:string)=>{
    if(!client||!family?.id||!window.confirm("Excluir o orçamento desta categoria neste mês?"))return;
    setBusy(true);setError("");const {error}=await client.from("monthly_budgets").delete().eq("id",id).eq("family_id",family.id);
    if(error)setError(error.message);else{await refreshBudgetData();setMessage("Orçamento excluído.");}setBusy(false);
  };
  const refreshDebtData=async()=>{
    if(!client||!family?.id)return;
    const [dr,pr]=await Promise.all([
      client.from("debts").select("id,debt_type,creditor,description,original_amount,current_balance,monthly_amount,annual_interest_rate,due_day,start_date,end_date,notes,active").eq("family_id",family.id).order("active",{ascending:false}).order("creditor"),
      client.from("debt_payments").select("id,debt_id,amount,principal_amount,interest_amount,paid_on,notes").eq("family_id",family.id).order("paid_on",{ascending:false})
    ]);
    if(dr.error)throw dr.error;if(pr.error)throw pr.error;
    setDebts((dr.data??[]) as Debt[]);setDebtPayments((pr.data??[]) as DebtPayment[]);
  };
  const resetDebtForm=()=>{setShowDebtForm(false);setEditingDebtId(null);setDebtType("agreement");setDebtCreditor("");setDebtDescription("");setDebtOriginal("");setDebtBalanceInput("");setDebtMonthly("");setDebtInterestRate("");setDebtDueDay("");setDebtStartDate("");setDebtEndDate("");setDebtNotes("");};
  const editDebt=(d:Debt)=>{setEditingDebtId(d.id);setDebtType(d.debt_type);setDebtCreditor(d.creditor);setDebtDescription(d.description);setDebtOriginal(d.original_amount==null?"":String(d.original_amount));setDebtBalanceInput(d.current_balance==null?"":String(d.current_balance));setDebtMonthly(d.monthly_amount==null?"":String(d.monthly_amount));setDebtInterestRate(d.annual_interest_rate==null?"":String(d.annual_interest_rate));setDebtDueDay(d.due_day==null?"":String(d.due_day));setDebtStartDate(d.start_date??"");setDebtEndDate(d.end_date??"");setDebtNotes(d.notes??"");setShowDebtForm(true);};
  const saveDebt=async(e:FormEvent)=>{e.preventDefault();if(!client||!family?.id)return;
    const num=(v:string)=>v.trim()===""?null:Number(v.replace(",","."));const original=num(debtOriginal),balance=num(debtBalanceInput),monthly=num(debtMonthly),rate=num(debtInterestRate),day=debtDueDay?Number(debtDueDay):null;
    if(!debtCreditor.trim()||!debtDescription.trim()||[original,balance,monthly,rate].some(v=>v!==null&&(!Number.isFinite(v)||v<0))||(rate!==null&&rate>1000)||(day!==null&&(!Number.isInteger(day)||day<1||day>31))){setError("Revise credor, descrição, valores e dia de vencimento.");return;}
    if(original!==null&&balance!==null&&balance>original){setError("O saldo atual não pode ser maior que o valor original.");return;}
    setBusy(true);setError("");setMessage("");
    const payload={debt_type:debtType,creditor:debtCreditor.trim(),description:debtDescription.trim(),original_amount:original,current_balance:balance,monthly_amount:monthly,annual_interest_rate:rate,due_day:day,start_date:debtStartDate||null,end_date:debtEndDate||null,notes:debtNotes.trim()||null};
    const result=editingDebtId?await client.from("debts").update(payload).eq("id",editingDebtId).eq("family_id",family.id):await client.from("debts").insert({family_id:family.id,...payload});
    if(result.error)setError(result.error.message);else{await refreshDebtData();resetDebtForm();setMessage(editingDebtId?"Dívida atualizada.":"Dívida cadastrada.");}
    setBusy(false);
  };
  const toggleDebt=async(d:Debt)=>{if(!client||!family?.id)return;setBusy(true);setError("");const r=await client.from("debts").update({active:!d.active}).eq("id",d.id).eq("family_id",family.id);if(r.error)setError(r.error.message);else{await refreshDebtData();setMessage(d.active?"Dívida arquivada.":"Dívida reativada.");}setBusy(false);};
  const registerDebtPayment=async(e:FormEvent)=>{e.preventDefault();if(!client||!family?.id||!paymentDebtId)return;
    const total=Number(debtPaymentTotal.replace(",",".")),interest=Number(debtPaymentInterest.replace(",","."));const debt=debts.find(d=>d.id===paymentDebtId);const principal=total-interest;
    if(!debt||!Number.isFinite(total)||!Number.isFinite(interest)||total<=0||interest<0||principal<0){setError("Informe um pagamento válido e juros não superiores ao total pago.");return;}
    const balance=Number(debt.current_balance??0);if(principal>balance+0.009){setError("A amortização do principal não pode superar o saldo devedor atual.");return;}
    setBusy(true);setError("");setMessage("");
    const inserted=await client.from("debt_payments").insert({family_id:family.id,debt_id:debt.id,account_id:debtPaymentAccount||null,amount:total,principal_amount:principal,interest_amount:interest,paid_on:debtPaymentDate,notes:debtPaymentNotes.trim()||null});
    if(inserted.error){setError(inserted.error.message);setBusy(false);return;}
    const updated=await client.from("debts").update({current_balance:Math.max(0,balance-principal)}).eq("id",debt.id).eq("family_id",family.id);
    if(updated.error){setError("Pagamento salvo, mas não foi possível atualizar o saldo. Atualize a tela e confira o registro: "+updated.error.message);setBusy(false);return;}
    setPaymentDebtId(null);setDebtPaymentTotal("");setDebtPaymentInterest("0");setDebtPaymentNotes("");await refreshDebtData();setMessage("Pagamento registrado e saldo atualizado.");setBusy(false);
  };
  const refreshFinancialGoals=async()=>{
    if(!client||!family?.id)return;
    const start=isoDate(selectedMonth),end=isoDate(new Date(selectedMonth.getFullYear(),selectedMonth.getMonth()+1,1));
    const [goalsResult,transactionsResult,paymentsResult,invoicePaymentsResult]=await Promise.all([
      client.from("financial_goals").select("id,goal_name,goal_type,target_month,target_amount,category_id,notes").eq("family_id",family.id).eq("target_month",start).order("created_at"),
      client.from("transactions").select("kind,amount,occurred_on,category_id,notes").eq("family_id",family.id).gte("occurred_on",start).lt("occurred_on",end).in("kind",["income","expense"]),
      client.from("debt_payments").select("amount,paid_on").eq("family_id",family.id).gte("paid_on",start).lt("paid_on",end),
      client.from("credit_card_invoice_payments").select("amount,paid_on").eq("family_id",family.id).gte("paid_on",start).lt("paid_on",end)
    ]);
    if(goalsResult.error)throw goalsResult.error;if(transactionsResult.error)throw transactionsResult.error;if(paymentsResult.error)throw paymentsResult.error;if(invoicePaymentsResult.error)throw invoicePaymentsResult.error;
    const goals=(goalsResult.data??[]) as FinancialGoal[];
    const txs=transactionsResult.data??[],payments=paymentsResult.data??[],invoicePayments=invoicePaymentsResult.data??[];
    const debtTotal=payments.reduce((sum,p)=>sum+Number(p.amount),0);
    const incomeTotal=txs.filter(t=>t.kind==="income").reduce((sum,t)=>sum+Number(t.amount),0);
    const expenseTotal=txs.filter(t=>t.kind==="expense").reduce((sum,t)=>sum+Number(t.amount),0);
    const invoiceTotal=invoicePayments.reduce((sum,p)=>sum+Number(p.amount),0);
    const savingsSurplus=Math.max(0,incomeTotal-expenseTotal-debtTotal-invoiceTotal);
    const progress:Record<string,number>={};
    goals.forEach(g=>{progress[g.id]=g.goal_type==="debt_payment"?debtTotal:g.goal_type==="savings"?savingsSurplus:txs.filter(t=>t.kind==="expense"&&g.category_id&&t.category_id===g.category_id).reduce((sum,t)=>sum+Number(t.amount),0);});
    setFinancialGoals(goals);setGoalProgress(progress);
  };
  const resetGoalForm=()=>{setShowGoalForm(false);setEditingGoalId(null);setGoalName("");setGoalType("savings");setGoalAmount("");setGoalCategoryId("");setGoalNotes("");};
  const editFinancialGoal=(g:FinancialGoal)=>{setEditingGoalId(g.id);setGoalName(g.goal_name);setGoalType(g.goal_type);setGoalAmount(String(g.target_amount));setGoalCategoryId(g.category_id??"");setGoalNotes(g.notes??"");setShowGoalForm(true);};
  const saveFinancialGoal=async(e:FormEvent)=>{
    e.preventDefault();if(!client||!family?.id)return;
    const amount=Number(goalAmount.replace(",","."));
    const categoryRequired=goalType==="spending_limit";const selectedCategory=categories.find(c=>c.id===goalCategoryId);if(!goalName.trim()||!Number.isFinite(amount)||amount<=0||(categoryRequired&&!selectedCategory)||(goalType==="spending_limit"&&selectedCategory?.kind!=="expense")){setError("Informe nome, valor e uma categoria compatível com o tipo da meta.");return;}
    setBusy(true);setError("");setMessage("");
    const wasEditing=Boolean(editingGoalId);const payload={goal_name:goalName.trim(),goal_type:goalType,target_month:isoDate(selectedMonth),target_amount:amount,category_id:categoryRequired?goalCategoryId:null,notes:goalNotes.trim()||null};
    const result=editingGoalId?await client.from("financial_goals").update(payload).eq("id",editingGoalId).eq("family_id",family.id):await client.from("financial_goals").insert({family_id:family.id,...payload});
    if(result.error)setError(result.error.message);else{resetGoalForm();await refreshFinancialGoals();setMessage(wasEditing?"Meta atualizada.":"Meta financeira cadastrada.");}
    setBusy(false);
  };
  const deleteFinancialGoal=async(id:string)=>{
    if(!client||!family?.id||!window.confirm("Excluir esta meta financeira?"))return;
    setBusy(true);const {error}=await client.from("financial_goals").delete().eq("id",id).eq("family_id",family.id);
    if(error)setError(error.message);else{await refreshFinancialGoals();setMessage("Meta excluída.");}setBusy(false);
  };
  useEffect(()=>{if(activeView==="planning")void refreshFinancialGoals().catch(e=>setError(e.message));},[activeView,selectedMonth,family?.id]);
  const payoffProjection=useMemo(()=>{
    const source=debts.filter(d=>d.active&&Number(d.current_balance??0)>0);
    const rows=source.map(d=>({id:d.id,label:d.creditor+" · "+d.description,balance:Number(d.current_balance??0),payment:Number(d.monthly_amount??0),rate:d.annual_interest_rate==null?null:Number(d.annual_interest_rate)})).filter(d=>d.balance>0);
    const hasRates=rows.length>0&&rows.every(d=>d.rate!==null);
    const strategy=payoffStrategy==="avalanche"&&hasRates?"avalanche":"snowball";
    const extra=Math.max(0,Number(extraDebtBudget.replace(",","."))||0);
    let months=0,totalInterest=0,stalled=false;
    while(rows.some(d=>d.balance>0.01)&&months<600){
      months++;
      rows.forEach(d=>{if(d.balance>0)d.balance+=d.balance*(d.rate??0)/100/12;});
      rows.forEach(d=>{if(d.balance>0){const pay=Math.min(d.balance,d.payment);d.balance-=pay;}});
      let remaining=extra;
      const ordered=[...rows].filter(d=>d.balance>0).sort((a,b)=>strategy==="avalanche"?(b.rate??0)-(a.rate??0):a.balance-b.balance);
      for(const d of ordered){if(remaining<=0)break;const pay=Math.min(d.balance,remaining);d.balance-=pay;remaining-=pay;}
      rows.forEach(d=>{if(d.rate!==null&&d.balance>0)totalInterest+=0;});
      if(rows.every(d=>d.balance>0.01&&d.payment<=0)&&extra<=0){stalled=true;break;}
    }
    return {count:source.length,months:months>=600||stalled?null:months,totalInterest,hasRates,strategy,extra};
  },[debts,extraDebtBudget,payoffStrategy]);
  const refreshCardData = async () => {
    if(!client||!family?.id)return;
    const [cardResult,invoiceResult]=await Promise.all([
      client.from("credit_cards").select("id,name,issuer,credit_limit,closing_day,due_day,account_id,active").eq("family_id",family.id).order("name"),
      client.from("credit_card_invoices").select("id,credit_card_id,original_amount,due_on,reference_month").eq("family_id",family.id).order("due_on",{ascending:true})
    ]);
    if(cardResult.error)throw cardResult.error;if(invoiceResult.error)throw invoiceResult.error;
    const rows=(invoiceResult.data??[]) as Invoice[];const ids=rows.map(x=>x.id);
    let charges:{invoice_id:string;amount:number|string}[]=[];let payments:{id:string;invoice_id:string;amount:number|string;paid_on:string;transaction_id:string|null}[]=[];
    if(ids.length){const [cr,pr]=await Promise.all([client.from("invoice_charges").select("invoice_id,amount").in("invoice_id",ids),client.from("credit_card_invoice_payments").select("id,invoice_id,amount,paid_on,transaction_id").eq("family_id",family.id).in("invoice_id",ids)]);if(cr.error)throw cr.error;if(pr.error)throw pr.error;charges=cr.data??[];payments=pr.data??[];}
    const sum=(list:{invoice_id:string;amount:number|string}[])=>{const map=new Map<string,number>();list.forEach(x=>map.set(x.invoice_id,(map.get(x.invoice_id)??0)+Number(x.amount)));return map;};
    const cm=sum(charges),pm=sum(payments),cardRows=(cardResult.data??[]) as Card[],names=new Map(cardRows.map(x=>[x.id,x.name]));
    setCards(cardRows);setInvoicePaymentRows(payments.map(p=>{const invoice=rows.find(x=>x.id===p.invoice_id);return {...p,cardName:names.get(invoice?.credit_card_id??"")??"Cartão",reference_month:invoice?.reference_month??""};}).sort((a,b)=>b.paid_on.localeCompare(a.paid_on)));setInvoices(rows.map(x=>({...x,cardName:names.get(x.credit_card_id)??"Cartão",paidAmount:pm.get(x.id)??0,totalAmount:Number(x.original_amount)+(cm.get(x.id)??0),outstanding:Math.max(0,Number(x.original_amount)+(cm.get(x.id)??0)-(pm.get(x.id)??0))})).filter(x=>x.outstanding>0));
  };
  useEffect(()=>{if(activeView==="cards")void refreshCardData().catch(e=>setError(e.message));},[activeView,family?.id]);
  const resetCardForm=()=>{setShowCardForm(false);setEditingCardId(null);setCardName("");setCardIssuer("");setCardLimit("");setCardClosingDay("");setCardDueDay("");setCardAccount("");};
  const editCard=(x:Card)=>{setEditingCardId(x.id);setCardName(x.name);setCardIssuer(x.issuer??"");setCardLimit(x.credit_limit==null?"":String(x.credit_limit));setCardClosingDay(x.closing_day==null?"":String(x.closing_day));setCardDueDay(x.due_day==null?"":String(x.due_day));setCardAccount(x.account_id??"");setShowCardForm(true);};
  const toggleCard=async(x:Card)=>{if(!client||!family?.id)return;setBusy(true);setError("");setMessage("");const r=await client.from("credit_cards").update({active:!x.active}).eq("id",x.id).eq("family_id",family.id);if(r.error)setError(r.error.message);else{await refreshLinkedFinancialViews();setMessage(x.active?"Cartão arquivado.":"Cartão reativado.");}setBusy(false);};
  const saveCard=async(e:FormEvent)=>{e.preventDefault();if(!client||!family?.id)return;const limit=cardLimit.trim()?Number(cardLimit.replace(",",".")):null;const close=cardClosingDay?Number(cardClosingDay):null;const due=cardDueDay?Number(cardDueDay):null;if(limit!==null&&(!Number.isFinite(limit)||limit<0)){setError("Informe um limite válido.");return;}if([close,due].some(x=>x!==null&&(!Number.isInteger(x)||x<1||x>31))){setError("Os dias de fechamento e vencimento devem estar entre 1 e 31.");return;}setBusy(true);setError("");setMessage("");const payload={name:cardName.trim(),issuer:cardIssuer.trim()||null,credit_limit:limit,closing_day:close,due_day:due,account_id:cardAccount||null};const res=editingCardId?await client.from("credit_cards").update(payload).eq("id",editingCardId).eq("family_id",family.id):await client.from("credit_cards").insert({family_id:family.id,...payload});if(res.error)setError(res.error.message);else{await refreshLinkedFinancialViews();setMessage(editingCardId?"Cartão atualizado.":"Cartão cadastrado.");resetCardForm();}setBusy(false);};
  const createInvoice=async(e:FormEvent)=>{e.preventDefault();if(!client||!family?.id)return;const amount=Number(invoiceAmount.replace(",","."));if(!invoiceCardId||!Number.isFinite(amount)||amount<0||!invoiceReferenceMonth||!invoiceDueOn){setError("Preencha cartão, mês de referência, vencimento e valor válido.");return;}setBusy(true);setError("");setMessage("");const payload={credit_card_id:invoiceCardId,reference_month:invoiceReferenceMonth.slice(0,7)+"-01",due_on:invoiceDueOn,original_amount:amount};const res=editingInvoiceId?await client.from("credit_card_invoices").update(payload).eq("id",editingInvoiceId).eq("family_id",family.id):await client.from("credit_card_invoices").insert({family_id:family.id,...payload});if(res.error)setError(res.error.code==="23505"?"Já existe uma fatura deste cartão para o mês informado.":res.error.message);else{await refreshLinkedFinancialViews();setShowInvoiceForm(false);setEditingInvoiceId(null);setInvoiceAmount("");setMessage(editingInvoiceId?"Fatura atualizada. Pagamentos já realizados foram preservados.":"Fatura cadastrada.");}setBusy(false);};
  const registerPayment=async(e:FormEvent)=>{e.preventDefault();if(!client||!family?.id||!paymentInvoiceId)return;const amount=Number(paymentAmount.replace(",","."));if(!Number.isFinite(amount)||amount<=0){setError("Informe um pagamento maior que zero.");return;}const invoice=invoices.find(x=>x.id===paymentInvoiceId);if(invoice&&amount>invoice.outstanding+0.009){setError("O pagamento não pode ser maior que o saldo em aberto.");return;}setBusy(true);setError("");setMessage("");const card=cards.find(x=>x.id===invoice?.credit_card_id);const tx=await client.from("transactions").insert({family_id:family.id,account_id:paymentAccount||card?.account_id||null,category_id:null,kind:"expense",description:"Pagamento fatura "+(card?.name??"cartão")+" · "+(invoice?.reference_month.slice(0,7)??""),amount,occurred_on:paymentDate,competence_month:(invoice?.reference_month??paymentDate).slice(0,7)+"-01",notes:"Pagamento de fatura de cartão",created_by:session.user.id}).select("id").single();if(tx.error){setError(tx.error.message);setBusy(false);return;}const res=await client.from("credit_card_invoice_payments").insert({family_id:family.id,invoice_id:paymentInvoiceId,amount,paid_on:paymentDate,account_id:paymentAccount||card?.account_id||null,transaction_id:tx.data.id});if(res.error){const rollback=await client.from("transactions").delete().eq("id",tx.data.id).eq("family_id",family.id);setError(rollback.error?"Falha ao registrar pagamento e desfazer movimentação: "+res.error.message:res.error.message);}else{setPaymentInvoiceId(null);setPaymentAmount("");await refreshLinkedFinancialViews();setMessage("Pagamento registrado e vinculado às movimentações financeiras.");}setBusy(false);};
  const registerCharge=async(e:FormEvent)=>{e.preventDefault();if(!client||!family?.id||!chargeInvoiceId)return;const amount=Number(chargeAmount.replace(",","."));if(!Number.isFinite(amount)||amount<=0||!chargeDescription.trim()){setError("Informe descrição e valor maior que zero.");return;}setBusy(true);setError("");setMessage("");const res=await client.from("invoice_charges").insert({family_id:family.id,invoice_id:chargeInvoiceId,charge_type:chargeType,description:chargeDescription.trim(),amount,charged_on:chargeDate});if(res.error)setError(res.error.message);else{setChargeInvoiceId(null);setChargeAmount("");setChargeDescription("");await refreshLinkedFinancialViews();setMessage("Encargo adicionado à fatura.");}setBusy(false);};


  const handleBankStatementFile=async(file:File|null)=>{
    if(!file)return;setBankImportLoading(true);setBankImportError("");setBankImportRows([]);setBankImportFile(file.name);
    try{
      const ext=file.name.toLowerCase().endsWith(".ofx")?"ofx":file.name.toLowerCase().endsWith(".csv")?"csv":"";
      if(!ext)throw new Error("Formato não suportado. Selecione um arquivo .OFX ou .CSV.");
      const parsed=parseBankStatement(await file.text(),ext);
      if(!parsed.length)throw new Error("Nenhuma movimentação válida foi encontrada no arquivo.");
      if(parsed.length>2000)throw new Error("O arquivo contém mais de 2.000 movimentações. Divida o extrato em períodos menores.");
      const min=parsed.reduce((a,b)=>a.date<b.date?a:b).date,max=parsed.reduce((a,b)=>a.date>b.date?a:b).date;
      const existing=await client!.from("transactions").select("id,description,amount,occurred_on,kind").eq("family_id",family!.id).gte("occurred_on",min).lte("occurred_on",max);
      if(existing.error)throw existing.error;
      const history=await client!.from("transactions").select("description,kind,category_id").eq("family_id",family!.id).not("category_id","is",null).order("occurred_on",{ascending:false}).limit(1500);
      if(history.error)throw history.error;
      const rows:BankImportRow[]=parsed.map((row,index)=>{
        const exact=(existing.data??[]).some(t=>t.occurred_on===row.date&&Number(t.amount)===row.amount&&t.kind===row.kind&&normalizeImportText(t.description)===normalizeImportText(row.description));
        const tokens=normalizeImportText(row.description).match(/[a-z0-9]{3,}/g)??[];
        const scores=new Map<string,number>();
        for(const prior of history.data??[]){if(prior.kind!==row.kind||!prior.category_id)continue;const priorText=normalizeImportText(prior.description);const overlap=tokens.filter(token=>priorText.includes(token)).length;if(overlap>0)scores.set(prior.category_id,(scores.get(prior.category_id)??0)+overlap);}
        const suggested=[...scores.entries()].sort((a,b)=>b[1]-a[1])[0]?.[0]??null;
        return {...row,id:"bank-"+index,category_id:suggested,account_id:bankImportAccount,duplicate:exact};
      });
      setBankImportRows(rows);
    }catch(e){setBankImportError(e instanceof Error?e.message:"Não foi possível ler o extrato.");}
    finally{setBankImportLoading(false);}
  };
  const updateBankImportRow=(id:string,patch:Partial<BankImportRow>)=>setBankImportRows(rows=>rows.map(row=>row.id===id?{...row,...patch}:row));
  const confirmBankImport=async()=>{
    if(!client||!family?.id||!session?.user?.id)return;
    const selected=bankImportRows.filter(row=>!row.duplicate);
    if(!selected.length){setBankImportError("Não há movimentações novas para importar.");return;}
    if(!bankImportAccount){setBankImportError("Selecione a conta bancária de destino.");return;}
    if(selected.some(row=>!row.description.trim()||!Number.isFinite(row.amount)||row.amount<=0)){setBankImportError("Revise as descrições e os valores antes de importar.");return;}
    setBusy(true);setBankImportError("");setMessage("");
    const payload=selected.map(row=>({family_id:family.id,account_id:bankImportAccount,category_id:row.category_id,kind:row.kind,description:row.description.trim().slice(0,140),amount:row.amount,occurred_on:row.date,competence_month:row.date.slice(0,7)+"-01",notes:"Importado do extrato "+bankImportFile,created_by:session.user.id}));
    const result=await client.from("transactions").insert(payload);
    if(result.error)setBankImportError(result.error.message);
    else{setMessage(selected.length+" movimentação(ões) importada(s).");setBankImportRows([]);setBankImportFile("");await refreshLinkedFinancialViews();}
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
    <aside className="sidebar"><div className="sidebar-brand"><div className="brand-mark"><Wallet size={23}/></div><div><strong>Finanças</strong><span>DA FAMÍLIA</span></div></div><div className="sidebar-family"><span>ESPAÇO FAMILIAR</span><strong>{family.name}</strong><small><CheckCircle2 size={13}/> Compartilhado</small></div><nav className="side-nav">
<div className={"nav-item "+(activeView==="alerts"?"active":"")} role="button" tabIndex={0} onClick={()=>setActiveView("alerts")}><AlertCircle size={17}/> Alertas financeiros</div>
<div className={"nav-item "+(activeView==="overview"?"active":"")} role="button" tabIndex={0} onClick={()=>setActiveView("overview")}><Wallet size={17}/> Painel geral</div>
<div className={"nav-item "+(activeView==="payables"?"active":"")} role="button" tabIndex={0} onClick={()=>setActiveView("payables")}><CheckCircle2 size={17}/> Contas a pagar</div>
<div className={"nav-item "+(activeView==="debts"?"active":"")} role="button" tabIndex={0} onClick={()=>{setActiveView("debts");resetDebtForm();setPaymentDebtId(null);void refreshDebtData().catch(e=>setError(e.message));}}><ReceiptText size={17}/> 1. Empréstimos e financiamentos</div>
<div className={"nav-item "+(activeView==="cards"?"active":"")} role="button" tabIndex={0} onClick={()=>{setActiveView("cards");resetCardForm();setShowInvoiceForm(false);}}><CreditCard size={17}/> 2. Cartões e faturas</div>
<div className={"nav-item "+(activeView==="recurring"?"active":"")} role="button" tabIndex={0} onClick={()=>{setActiveView("recurring");resetRecurringForm();}}><CalendarDays size={17}/> 3. Contas recorrentes</div>
<div className={"nav-item "+(activeView==="transactions"?"active":"")} role="button" tabIndex={0} onClick={()=>setActiveView("transactions")}><ArrowDownLeft size={17}/> Receitas e despesas</div>
<div className={"nav-item "+(activeView==="accounts"?"active":"")} role="button" tabIndex={0} onClick={()=>{setActiveView("accounts");resetSettingForm();}}><Wallet size={17}/> Contas bancárias</div>
<div className={"nav-item "+(activeView==="categories"?"active":"")} role="button" tabIndex={0} onClick={()=>{setActiveView("categories");resetSettingForm();}}><ReceiptText size={17}/> Categorias</div>
<div className={"nav-item "+(activeView==="budget"?"active":"")} role="button" tabIndex={0} onClick={()=>{setActiveView("budget");resetBudgetForm();void refreshBudgetData().catch(e=>setError(e.message));}}><PiggyBank size={17}/> Orçamento familiar</div>
<div className={"nav-item "+(activeView==="cashflow"?"active":"")} role="button" tabIndex={0} onClick={()=>{setActiveView("cashflow");void refreshCashflowData();}}><TrendingUp size={17}/> Fluxo de caixa</div>
<div className={"nav-item "+(activeView==="reports"?"active":"")} role="button" tabIndex={0} onClick={()=>setActiveView("reports")}><ReceiptText size={17}/> Relatórios</div>
<div className={"nav-item "+(activeView==="import"?"active":"")} role="button" tabIndex={0} onClick={()=>{setActiveView("import");setBankImportError("");}}><ArrowDownLeft size={17}/> Importar extrato</div>
<div className={"nav-item "+(activeView==="planning"?"active":"")} role="button" tabIndex={0} onClick={()=>{setActiveView("planning");void refreshFinancialGoals();void refreshDebtData();}}><PiggyBank size={17}/> Planejamento 2027</div>
</nav><div className="sidebar-bottom"><div className="privacy-note"><ShieldCheck size={16}/><span>Seus dados são privados e visíveis apenas aos membros da família.</span></div><button className="logout-button" onClick={()=>client.auth.signOut()}><LogOut size={16}/> Sair da conta</button></div></aside>
    <section className="dashboard-main"><header className="dashboard-topbar"><div><span className="eyebrow">PAINEL FINANCEIRO</span><h1>{activeView==="payables"?"Contas a pagar":activeView==="alerts"?"Alertas financeiros":activeView==="import"?"Importar extrato bancário":activeView==="reports"?"Relatórios e fechamento":activeView==="planning"?"Planejamento financeiro":activeView==="cashflow"?"Fluxo de caixa":activeView==="recurring"?"Contas recorrentes":activeView==="budget"?"Orçamento familiar":activeView==="cards"?"Cartões e faturas":activeView==="debts"?"Dívidas e acordos":activeView==="transactions"?"Receitas e despesas":activeView==="accounts"?"Contas bancárias":activeView==="categories"?"Categorias":"Visão geral"}</h1></div><div className="top-user"><div className="avatar">{(session.user.user_metadata?.full_name||session.user.email||"F").slice(0,1).toUpperCase()}</div><div><strong>{session.user.user_metadata?.full_name||"Membro da família"}</strong><span>{session.user.email}</span></div><button className="icon-button" title="Sair" onClick={()=>client.auth.signOut()}><LogOut size={17}/></button></div></header>
      <div className="dashboard-content"><div className="welcome-row"><div><h2>Olá, {(session.user.user_metadata?.full_name||"bem-vindo").split(" ")[0]} 👋</h2><p>Acompanhe a saúde financeira da família em um só lugar.</p></div><div className="month-select"><CalendarDays size={16}/><input aria-label="Mês de referência" type="month" value={selectedMonth.getFullYear()+"-"+String(selectedMonth.getMonth()+1).padStart(2,"0")} onChange={(e)=>{const parts=e.target.value.split("-").map(Number);if(parts[0]&&parts[1])setSelectedMonth(new Date(parts[0],parts[1]-1,1));}}/></div></div>
      {activeView === "payables" ? <section className="transactions-module payables-module">
        <div className="module-heading"><div><h2>Central de contas a pagar</h2><p>Compromissos de empréstimos, faturas e contas recorrentes, incluindo pendências vencidas de meses anteriores.</p></div><button className="secondary-button" onClick={()=>void refreshPayablesData()} disabled={payablesLoading}><RefreshCw size={15}/> Atualizar</button></div>
        {payablesError&&<p className="notice error">{payablesError}</p>}{message&&<p className="notice success">{message}</p>}{error&&<p className="notice error">{error}</p>}
        {payingPayable&&<form ref={payableActionFormRef} className="panel transaction-form payable-action-form" onSubmit={registerPayableInstallmentPayment}><div className="panel-heading"><div><h3>Lançar pagamento da parcela</h3><p>{payingPayable.title} · Vencimento {dateBR(payingPayable.dueOn)} · Saldo {money(payingPayable.outstanding)}</p></div><button type="button" className="icon-button" onClick={()=>{const id=payingPayable.id;setPayingPayable(null);returnToPayableRow(id);}} aria-label="Fechar">×</button></div><div className="transaction-form-grid"><label>Valor pago (R$)<input type="number" min="0.01" max={payingPayable.outstanding.toFixed(2)} step="0.01" value={payablePaymentAmount} onChange={e=>setPayablePaymentAmount(e.target.value)} required/></label>{payingPayable.source==="Empréstimo"&&<label>Parte referente a juros (R$)<input type="number" min="0" step="0.01" value={payablePaymentInterest} onChange={e=>setPayablePaymentInterest(e.target.value)} required/></label>}<label>Data de pagamento<input type="date" value={payablePaymentDate} onChange={e=>setPayablePaymentDate(e.target.value)} required/></label><label>Conta de origem<select value={payablePaymentAccount} onChange={e=>setPayablePaymentAccount(e.target.value)}><option value="">Não informar</option>{accounts.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label></div>{payingPayable.source==="Empréstimo"&&<p className="form-hint">Amortização do principal: {money(Math.max(0,Number(payablePaymentAmount||0)-Number(payablePaymentInterest||0)))}.</p>}<div className="form-actions"><button type="button" className="secondary-button" onClick={()=>{const id=payingPayable.id;setPayingPayable(null);returnToPayableRow(id);}}>Cancelar</button><button className="primary-button" disabled={busy}>Confirmar pagamento</button></div></form>}{editingPayable&&<form ref={payableActionFormRef} className="panel transaction-form payable-action-form" onSubmit={savePayableInstallment}><div className="panel-heading"><div><h3>Editar parcela</h3><p>{editingPayable.title} · Vencimento {dateBR(editingPayable.dueOn)}</p></div><button type="button" className="icon-button" onClick={()=>{const id=editingPayable.id;setEditingPayable(null);returnToPayableRow(id);}}>×</button></div><div className="transaction-form-grid"><label>Valor da parcela (R$)<input type="number" min={editingPayable.paid} step="0.01" value={payableEditAmount} onChange={e=>setPayableEditAmount(e.target.value)} required/></label></div><p className="form-hint">O ajuste será aplicado somente a esta competência. Pagamentos já registrados serão mantidos.</p><div className="form-actions"><button type="button" className="secondary-button" onClick={()=>{const id=editingPayable.id;setEditingPayable(null);returnToPayableRow(id);}}>Cancelar</button><button className="primary-button" disabled={busy}>Salvar alteração</button></div></form>}
        {payablesLoading?<div className="dashboard-loading"><div className="spinner"/>Consolidando compromissos financeiros...</div>:<>
          <div className="metric-grid budget-metrics">
            <article role="button" tabIndex={0} aria-pressed={payablesFilter==="open"} onClick={()=>setPayablesFilter(current=>current==="open"?"all":"open")} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();setPayablesFilter(current=>current==="open"?"all":"open");}}} className={"metric-card metric-card-clickable"+(payablesFilter==="open"?" metric-card-selected":"")}><div className="metric-label">TOTAL EM ABERTO</div><strong className="negative-text">{money(payables.filter(p=>p.status==="open").reduce((s,p)=>s+p.outstanding,0))}</strong><small>Todos os períodos · Clique para filtrar</small></article>
            <article role="button" tabIndex={0} aria-pressed={payablesFilter==="overdue"} onClick={()=>setPayablesFilter(current=>current==="overdue"?"all":"overdue")} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();setPayablesFilter(current=>current==="overdue"?"all":"overdue");}}} className={"metric-card metric-card-clickable"+(payablesFilter==="overdue"?" metric-card-selected":"")}><div className="metric-label">VENCIDO</div><strong className="negative-text">{money(payables.filter(p=>p.status==="open"&&p.dueOn<isoDate(new Date())).reduce((s,p)=>s+p.outstanding,0))}</strong><small>Vencimentos anteriores a hoje · Clique para filtrar</small></article>
            <article role="button" tabIndex={0} aria-pressed={payablesFilter==="due-month-open"} onClick={()=>setPayablesFilter(current=>current==="due-month-open"?"all":"due-month-open")} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();setPayablesFilter(current=>current==="due-month-open"?"all":"due-month-open");}}} className={"metric-card metric-card-clickable"+(payablesFilter==="due-month-open"?" metric-card-selected":"")}><div className="metric-label">VENCE NO MÊS</div><strong>{money(payables.filter(p=>p.status==="open"&&p.dueOn.slice(0,7)===isoDate(selectedMonth).slice(0,7)).reduce((s,p)=>s+p.outstanding,0))}</strong><small>{monthLabel(selectedMonth)} · Clique para filtrar</small></article>
            <article role="button" tabIndex={0} aria-pressed={payablesFilter==="paid-month"} onClick={()=>setPayablesFilter(current=>current==="paid-month"?"all":"paid-month")} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();setPayablesFilter(current=>current==="paid-month"?"all":"paid-month");}}} className={"metric-card metric-card-clickable"+(payablesFilter==="paid-month"?" metric-card-selected":"")}><div className="metric-label">PAGO NO MÊS</div><strong className="positive-text">{money(payables.reduce((sum,p)=>sum+paidInSelectedMonth(p),0))}</strong><small>{monthLabel(selectedMonth)} · Clique para filtrar</small></article>
          </div>
          <div className="panel module-list"><div className="panel-heading"><div><h3>Compromissos financeiros</h3><p>O saldo considera pagamentos parciais registrados.</p></div><label>Exibir<select value={payablesFilter} onChange={e=>setPayablesFilter(e.target.value as typeof payablesFilter)}><option value="open">Todas em aberto</option><option value="due-month-open">Em aberto no mês</option><option value="month">Este mês (todos os status)</option><option value="overdue">Vencidas</option><option value="paid-month">Com pagamento no mês</option><option value="paid">Pagas</option><option value="all">Todas</option></select></label></div>
            {payableSections.length?
              payableSections.map(section=><section className="payable-section" key={section.id}>
                <div className="panel-heading payable-section-heading"><div><h3>{section.title}</h3>{section.subtitle&&<p>{section.subtitle}</p>}<small>{section.groups.length} grupo(s) · {section.groups.reduce((sum,g)=>sum+g.items.length,0)} lançamento(s)</small></div><strong>{money(section.groups.reduce((sum,g)=>sum+g.openCurrentAndPast,0))} <small>em aberto</small></strong></div>
                {section.groups.map(group=><div className="payable-group" key={group.id}>
                  <button type="button" className="transaction-row payable-row payable-group-row" aria-expanded={!!expandedPayableGroups[group.id]} onClick={()=>togglePayableGroup(group.id)}>
                    <div className="transaction-description"><span className="payable-expand-icon">{expandedPayableGroups[group.id]?"▾":"▸"}</span><div><strong>{group.title}</strong><small>{group.source} · {group.items.length} competência(s) · {dateBR(group.items[0].dueOn)} a {dateBR(group.items[group.items.length-1].dueOn)}</small></div></div>
                    <div><small>Em aberto</small><strong className={group.openCurrentAndPast>0?"negative-text":"positive-text"}>{money(group.openCurrentAndPast)}</strong></div>
                    <div><small>Pago</small><strong className="positive-text">{money(group.paid)}</strong></div>
                    <div><small>Valor acumulado</small><strong className={group.outstanding>0?"negative-text":"positive-text"}>{money(group.outstanding)}</strong></div>
                    <span className={group.outstanding<=0.009?"status-paid":"status-pending"}>{group.outstanding<=0.009?"Quitada":group.items.some(p=>p.status==="open"&&p.dueOn<isoDate(new Date()))?"Com vencidas":"Em aberto"}</span>
                    {group.source==="Empréstimo"&&group.items[0].debtInfo&&<div className="payable-debt-tooltip" role="tooltip"><strong>Dados do empréstimo / financiamento</strong><div><span>Valor original</span><b>{group.items[0].debtInfo.originalAmount==null?"Não informado":money(group.items[0].debtInfo.originalAmount)}</b></div><div><span>Saldo devedor</span><b>{group.items[0].debtInfo.currentBalance==null?"Não informado":money(group.items[0].debtInfo.currentBalance)}</b></div><div><span>Valor da parcela</span><b>{group.items[0].debtInfo.monthlyAmount==null?"Não informado":money(group.items[0].debtInfo.monthlyAmount)}</b></div><div><span>Dia do vencimento</span><b>{group.items[0].debtInfo.dueDay==null?"Não informado":"Todo dia "+group.items[0].debtInfo.dueDay}</b></div><div><span>Data final prevista</span><b>{group.items[0].debtInfo.endDate?dateBR(group.items[0].debtInfo.endDate):"Não informada"}</b></div></div>}
                  </button>
                  {expandedPayableGroups[group.id]&&<div className="payable-details"><div className="payable-detail-head"><strong>Detalhamento mês a mês</strong><span>{group.items.length} competência(s)</span></div>
                    {group.items.map(item=><div className="payable-detail-row" key={item.id} data-payable-row={item.id}><div className="payable-detail-competence"><div className="row-actions payable-row-actions"><button type="button" className="icon-button" title="Editar valor" aria-label="Editar valor" onClick={()=>{setError("");setMessage("");setPayingPayable(null);setEditingPayable(item);setPayableEditAmount(item.total.toFixed(2));setPayableEditDueOn(item.dueOn);}}><Pencil size={13}/></button>{item.status==="open"&&<button type="button" className="icon-button" title="Lançar pagamento" aria-label="Lançar pagamento" onClick={()=>openPayablePayment(item)}><Banknote size={13}/></button>}</div><div className="payable-competence-label"><strong>{monthLabel(new Date(item.dueOn+"T12:00:00"))}</strong><small>Vencimento {dateBR(item.dueOn)} · {item.status==="paid"?"Paga":item.dueOn<isoDate(new Date())?"Vencida":"Em aberto"}</small></div></div><div><small>Valor</small><strong>{money(item.total)}</strong></div><div><small>Pago</small><strong className="positive-text">{money(item.paid)}</strong></div><div><small>Saldo</small><strong className={item.outstanding>0?"negative-text":"positive-text"}>{money(item.outstanding)}</strong></div></div>)}
                  </div>}
                </div>)}
              </section>)
              :<div className="empty-state"><strong>Nenhum compromisso encontrado</strong><p>Não há contas para o filtro selecionado.</p></div>}
          </div>
          <p className="form-hint">Despesas avulsas pendentes e parcialmente pagas também aparecem aqui. As parcelas de empréstimos são estimadas mensalmente a partir da data inicial e do vencimento cadastrado; pagamentos são associados ao mês em que foram registrados. Faturas e recorrências usam seus próprios vencimentos e históricos. Esta central consolida os dados sem criar lançamentos duplicados.</p>
        </>}
      </section> : activeView === "import" ? <section className="transactions-module bank-import-module">
        <div className="module-heading"><div><h2>Importação e conciliação</h2><p>Importe OFX ou CSV, confira possíveis duplicidades e classifique antes de gravar.</p></div></div>
        <div className="panel transaction-form"><div className="transaction-form-grid">
          <label>Arquivo do extrato<input type="file" accept=".ofx,.csv,text/csv,application/x-ofx" onChange={e=>void handleBankStatementFile(e.target.files?.[0]??null)}/></label>
          <label>Conta bancária de destino<select value={bankImportAccount} onChange={e=>{setBankImportAccount(e.target.value);setBankImportRows(rows=>rows.map(row=>({...row,account_id:e.target.value})));}}><option value="">Selecione a conta</option>{accounts.filter(a=>a.active).map(a=><option key={a.id} value={a.id}>{a.name}{a.institution?" · "+a.institution:""}</option>)}</select></label>
        </div><p className="form-hint">OFX padrão (inclusive arquivos SGML sem tags de fechamento) e CSV com colunas de data, descrição e valor. O arquivo é processado no navegador e não é armazenado.</p>
        {bankImportLoading&&<div className="dashboard-loading"><div className="spinner"/>Lendo extrato e sugerindo categorias...</div>}{bankImportError&&<p className="notice error">{bankImportError}</p>}</div>
        {bankImportRows.length>0&&<div className="panel module-list"><div className="panel-heading"><div><h3>Pré-visualização · {bankImportFile}</h3><p>{bankImportRows.length} movimentação(ões). Sugestões baseadas no histórico categorizado; revise antes de confirmar.</p></div><strong>{bankImportRows.filter(r=>r.duplicate).length} possível(is) duplicidade(s)</strong></div>
          <div className="transaction-table bank-import-table"><div className="transaction-head"><span>DATA / DESCRIÇÃO</span><span>TIPO</span><span>CATEGORIA</span><span>VALOR / STATUS</span></div>
            {bankImportRows.map(row=><div className="transaction-row" key={row.id}><div className="transaction-description"><strong>{row.description}</strong><small>{dateBR(row.date)}</small></div>
              <select aria-label="Tipo da movimentação" value={row.kind} onChange={e=>updateBankImportRow(row.id,{kind:e.target.value as "income"|"expense",category_id:null})}><option value="income">Receita</option><option value="expense">Despesa</option></select>
              <select aria-label="Categoria" value={row.category_id??""} onChange={e=>updateBankImportRow(row.id,{category_id:e.target.value||null})}><option value="">Sem categoria</option>{categories.filter(c=>c.kind===row.kind).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select>
              <div className="import-value-status"><input aria-label="Valor" type="number" min="0.01" step="0.01" value={row.amount} onChange={e=>updateBankImportRow(row.id,{amount:Number(e.target.value)})}/>{row.duplicate?<span className="import-duplicate">Duplicidade exata</span>:<span className="import-new">Novo</span>}<button type="button" className="text-button" onClick={()=>updateBankImportRow(row.id,{duplicate:!row.duplicate})}>{row.duplicate?"Incluir mesmo assim":"Ignorar"}</button></div>
            </div>)}
          </div>
          <div className="form-actions"><button type="button" className="secondary-button" onClick={()=>{setBankImportRows([]);setBankImportFile("");setBankImportError("");}}>Cancelar importação</button><button type="button" className="primary-button" onClick={()=>void confirmBankImport()} disabled={busy||!bankImportAccount||bankImportRows.every(r=>r.duplicate)}>{busy?"Importando...":"Confirmar "+bankImportRows.filter(r=>!r.duplicate).length+" lançamento(s)"}</button></div>
        </div>}
      </section> : activeView === "alerts" ? <section className="transactions-module alerts-module">
        <div className="module-heading"><div><h2>Central de alertas financeiros</h2><p>Vencimentos, parcelas e limites que merecem atenção. Os alertas são calculados com os dados atuais da família.</p></div><button className="secondary-button" onClick={()=>void refreshAlertsData()} disabled={alertsLoading}><RefreshCw size={15}/> Atualizar alertas</button></div>
        {alertsError&&<p className="notice error">{alertsError}</p>}
        {alertsLoading?<div className="dashboard-loading"><div className="spinner"/>Verificando compromissos financeiros...</div>:<>
          <div className="metric-grid alerts-metrics">
            <article className="metric-card"><div className="metric-label">ALERTAS EM ATRASO</div><strong className="negative-text">{financialAlerts.filter(a=>a.severity==="overdue").length}</strong><small>Precisam de atenção imediata</small></article>
            <article className="metric-card"><div className="metric-label">PRÓXIMOS VENCIMENTOS</div><strong>{financialAlerts.filter(a=>a.severity==="upcoming").length}</strong><small>Nos próximos 14 dias</small></article>
            <article className="metric-card"><div className="metric-label">AVISOS DE ORÇAMENTO</div><strong>{financialAlerts.filter(a=>a.source==="Orçamento familiar").length}</strong><small>Limites a partir de 80% utilizados</small></article>
          </div>
          <div className="panel module-list"><div className="panel-heading"><div><h3>O que precisa de atenção</h3><p>Compromissos vencidos ou com vencimento nos próximos 14 dias, orçamento e metas do mês atual.</p></div><strong>{financialAlerts.length} alerta(s)</strong></div>
            {financialAlerts.length?financialAlerts.map(alert=><div className={"alert-row "+alert.severity} key={alert.id}><div className="alert-icon"><AlertCircle size={18}/></div><div className="alert-copy"><strong>{alert.title}</strong><span>{alert.description} · {alert.source}{alert.dueOn?" · "+dateBR(alert.dueOn):""}</span></div><b>{money(alert.amount)}</b></div>):<div className="empty-state"><div className="empty-icon"><CheckCircle2 size={22}/></div><strong>Nenhum alerta financeiro encontrado</strong><p>Não há vencimentos próximos ou atrasados, nem limites de orçamento acima de 80% com os dados cadastrados.</p></div>}
          </div>
          <p className="form-hint">Os alertas são atualizados ao abrir esta tela ou selecionar “Atualizar alertas”. Eles não substituem a confirmação de pagamento no banco e não enviam notificações por e-mail ou push.</p>
        </>}
      </section> : activeView === "reports" ? <section className="transactions-module reports-module">
        <div className="module-heading"><div><h2>Relatórios e fechamento mensal</h2><p>Consolidação anual das movimentações e compromissos financeiros registrados.</p></div><div className="report-actions"><label>Ano<select value={reportYear} onChange={e=>setReportYear(Number(e.target.value))}>{Array.from({length:8},(_,i)=>new Date().getFullYear()-3+i).map(y=><option key={y} value={y}>{y}</option>)}</select></label><button className="secondary-button" onClick={()=>void refreshReportData()} disabled={reportLoading}><RefreshCw size={15}/> Atualizar</button><button className="primary-button" onClick={exportAnnualReport} disabled={!reportData||reportLoading}>Exportar CSV</button></div></div>
        {reportError&&<p className="notice error">{reportError}</p>}
        {reportLoading?<div className="dashboard-loading"><div className="spinner"/>Consolidando dados do ano...</div>:reportData?<><div className="metric-grid report-metrics">
          <article className="metric-card"><div className="metric-label">RECEITAS NO ANO</div><strong className="positive-text">{money(reportTotals.income)}</strong><small>Entradas registradas</small></article>
          <article className="metric-card"><div className="metric-label">DESPESAS NO ANO</div><strong className="negative-text">{money(reportTotals.expenses)}</strong><small>Saídas registradas</small></article>
          <article className="metric-card"><div className="metric-label">RESULTADO</div><strong className={reportTotals.result>=0?"positive-text":"negative-text"}>{money(reportTotals.result)}</strong><small>Receitas menos despesas</small></article>
          <article className="metric-card"><div className="metric-label">PAGAMENTOS DE DÍVIDAS</div><strong>{money(reportTotals.debtPaid)}</strong><small>Pagamentos efetivados</small></article>
        </div>
        <div className="panel report-table-panel"><div className="panel-heading"><div><h3>Fechamento por mês — {reportYear}</h3><p>Valores realizados conforme os registros do período.</p></div><strong>{reportData.transactions.length} lançamento(s)</strong></div>
          <div className="report-table-wrap"><table className="report-table"><thead><tr><th>Mês</th><th>Receitas</th><th>Despesas</th><th>Resultado</th><th>Orçamento</th><th>Dívidas pagas</th><th>Faturas pagas</th></tr></thead><tbody>{reportMonths.map(m=><tr key={m.key}><td>{new Date(reportYear,m.month-1,1).toLocaleDateString("pt-BR",{month:"long"})}</td><td className="positive-text">{money(m.income)}</td><td className="negative-text">{money(m.expenses)}</td><td className={m.result>=0?"positive-text":"negative-text"}>{money(m.result)}</td><td>{money(m.planned)}</td><td>{money(m.debtPaid)}</td><td>{money(m.cardsPaid)}</td></tr>)}</tbody><tfoot><tr><th>Total</th><th>{money(reportTotals.income)}</th><th>{money(reportTotals.expenses)}</th><th className={reportTotals.result>=0?"positive-text":"negative-text"}>{money(reportTotals.result)}</th><th>{money(reportTotals.planned)}</th><th>{money(reportTotals.debtPaid)}</th><th>{money(reportTotals.cardsPaid)}</th></tr></tfoot></table></div>
        </div>
        <div className="panel report-categories-panel"><div className="panel-heading"><div><h3>Despesas por categoria</h3><p>Distribuição das despesas lançadas em {reportYear}.</p></div><strong>{money(reportTotals.expenses)}</strong></div>
          {reportCategories.length?reportCategories.map(c=><div className="report-category-row" key={c.id}><div><strong>{c.name}</strong><span>{reportTotals.expenses>0?(c.amount/reportTotals.expenses*100).toFixed(1):"0,0"}% das despesas</span></div><strong>{money(c.amount)}</strong></div>):<div className="empty-state"><strong>Sem despesas registradas neste ano</strong><p>Quando houver lançamentos, a distribuição por categoria aparecerá aqui.</p></div>}
        </div>
        <p className="form-hint">O resultado é calculado por receitas menos despesas lançadas. Pagamentos de dívidas e faturas aparecem em colunas separadas para evitar dupla contagem quando compras de cartão já foram registradas como despesas. O relatório não altera nem bloqueia lançamentos; é uma consolidação para conferência.</p>
        </>:<div className="empty-state"><strong>Nenhum dado disponível</strong><p>Não foi possível carregar os dados deste ano.</p></div>}
      </section> : activeView === "planning" ? <section className="transactions-module planning-module">
        <div className="module-heading"><div><h2>Planejamento financeiro de 2027</h2><p>Metas mensais e simulação de quitação com base nos saldos e parcelas cadastrados.</p></div><button className="primary-button module-add" onClick={()=>{resetGoalForm();setShowGoalForm(true);}}><span>+</span> Nova meta</button></div>
        {message&&<p className="notice success">{message}</p>}{error&&<p className="notice error">{error}</p>}
        <div className="panel module-list"><div className="panel-heading"><div><h3>Metas de {monthLabel(selectedMonth)}</h3><p>Defina objetivos mensais de reserva, limite de gastos ou pagamento de dívidas.</p></div><strong>{financialGoals.length} meta(s)</strong></div>
          {showGoalForm&&<form className="transaction-form" onSubmit={saveFinancialGoal}><div className="transaction-form-grid">
            <label>Nome da meta<input value={goalName} onChange={e=>setGoalName(e.target.value)} required maxLength={120} placeholder="Ex.: Reservar para emergência"/></label>
            <label>Tipo<select value={goalType} onChange={e=>setGoalType(e.target.value as FinancialGoal["goal_type"])}><option value="savings">Economizar / reserva</option><option value="spending_limit">Limite de gastos</option><option value="debt_payment">Pagamento de dívidas</option></select></label>
            <label>Valor-alvo mensal (R$)<input type="number" min="0.01" step="0.01" value={goalAmount} onChange={e=>setGoalAmount(e.target.value)} required/></label>
            {goalType==="spending_limit"&&<label>Categoria para apuração<select value={goalCategoryId} onChange={e=>setGoalCategoryId(e.target.value)} required><option value="">Selecione a categoria</option>{categories.filter(c=>c.kind==="expense").map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
            <label>Observações<input value={goalNotes} onChange={e=>setGoalNotes(e.target.value)} maxLength={500} placeholder="Opcional"/></label>
          </div><div className="form-actions"><button type="button" className="secondary-button" onClick={resetGoalForm}>Cancelar</button><button className="primary-button" disabled={busy}>{editingGoalId?"Atualizar meta":"Salvar meta"}</button></div></form>}
          {financialGoals.length?financialGoals.map(g=>{const target=Number(g.target_amount),actual=goalProgress[g.id]??0,ratio=target>0?actual/target*100:0,limit=g.goal_type==="spending_limit",remaining=target-actual,cat=categories.find(c=>c.id===g.category_id);return <div className="goal-progress-row" key={g.id}><div className="goal-progress-heading"><div><strong>{g.goal_name}</strong><span>{{savings:"Reserva / economia",spending_limit:"Limite de gastos",debt_payment:"Pagamento de dívidas"}[g.goal_type]}{cat?" · "+cat.name:""}</span></div><strong className={limit&&remaining<0?"negative-text":""}>{money(actual)} <small>/ {money(target)}</small></strong></div><div className="goal-progress-track"><div className={"goal-progress-fill"+(limit&&ratio>100?" over":"")} style={{width:Math.min(100,ratio)+"%"}}/></div><div className="goal-progress-footer"><span>{limit?(remaining>=0?"Restam "+money(remaining)+" do limite":"Limite excedido em "+money(-remaining)):actual>=target?"Meta atingida!":"Faltam "+money(Math.max(0,remaining))}</span><span>{Math.round(ratio)}% {limit?"utilizado":"atingido"}</span></div>{g.goal_type==="savings"&&<p className="form-hint">Realizado calculado pelo superávit registrado no mês: receitas menos despesas, pagamentos de dívidas e pagamentos de faturas.</p>}{g.goal_type==="debt_payment"&&<p className="form-hint">Considera os pagamentos registrados em Dívidas e acordos.</p>}{g.goal_type==="spending_limit"&&!cat&&<p className="form-hint">Vincule uma categoria para começar a apurar o realizado.</p>}<div className="row-actions"><button type="button" onClick={()=>editFinancialGoal(g)} disabled={busy}>Editar</button><button type="button" className="danger-action" onClick={()=>deleteFinancialGoal(g.id)} disabled={busy}>Excluir</button></div></div>;}):<div className="empty-state"><strong>Nenhuma meta cadastrada para este mês</strong><p>Comece criando metas mensais para 2027. Use o seletor de mês no topo para alternar os períodos.</p></div>}
        </div>
        <div className="panel module-list"><div className="panel-heading"><div><h3>Simulador de quitação de dívidas</h3><p>Simulação matemática baseada no saldo atual, parcela mensal e taxa anual informados nos cadastros.</p></div></div>
          <div className="transaction-form-grid">
            <label>Valor extra disponível por mês (R$)<input type="number" min="0" step="0.01" value={extraDebtBudget} onChange={e=>setExtraDebtBudget(e.target.value)}/></label>
            <label>Estratégia<select value={payoffStrategy} onChange={e=>setPayoffStrategy(e.target.value as "snowball"|"avalanche")}><option value="snowball">Bola de neve (menor saldo primeiro)</option><option value="avalanche" disabled={!payoffProjection.hasRates}>Avalanche (maior juros primeiro)</option></select></label>
          </div>
          <div className="metric-grid budget-metrics"><article className="metric-card"><div className="metric-label">DÍVIDAS CONSIDERADAS</div><strong>{payoffProjection.count}</strong><small>Somente dívidas ativas com saldo positivo</small></article><article className="metric-card"><div className="metric-label">PRAZO ESTIMADO</div><strong>{payoffProjection.months===null?"Indeterminado":payoffProjection.months+" meses"}</strong><small>Com parcelas cadastradas e extra mensal</small></article><article className="metric-card"><div className="metric-label">EXTRA MENSAL</div><strong>{money(payoffProjection.extra)}</strong><small>Premissa ajustável da simulação</small></article></div>
          <p className="form-hint">{payoffProjection.hasRates?"Taxas anuais foram informadas para todas as dívidas consideradas.":"Há dívidas sem taxa anual cadastrada; a simulação usa 0% para essas dívidas. A estratégia avalanche fica indisponível até que todas tenham taxa informada."} A projeção não é uma promessa do credor: não considera tarifas, multas, mudanças contratuais ou novas compras. Não registra pagamentos reais.</p>
        </div>
      </section> : activeView === "cashflow" ? <section className="transactions-module cashflow-module">
        <div className="module-heading"><div><h2>Fluxo de caixa e previsão</h2><p>Visão consolidada dos próximos seis meses, a partir do mês selecionado.</p></div><button className="secondary-button" onClick={()=>void refreshCashflowData()} disabled={cashflowLoading}><RefreshCw size={15}/> Atualizar</button></div>
        {cashflowError&&<p className="notice error">{cashflowError}</p>}
        {cashflowLoading?<div className="dashboard-loading"><div className="spinner"/>Calculando receitas e compromissos...</div>:cashflowData&&cashflowMonths.length>0?<>
          <div className="metric-grid cashflow-metrics">
            <article className="metric-card"><div className="metric-label">RECEITAS REGISTRADAS</div><strong className="positive-text">{money(cashflowMonths[0].income)}</strong><small>{monthLabel(selectedMonth)}</small></article>
            <article className="metric-card"><div className="metric-label">DESPESAS REGISTRADAS</div><strong className="negative-text">{money(cashflowMonths[0].expenses)}</strong><small>Movimentações já lançadas</small></article>
            <article className="metric-card"><div className="metric-label">COMPROMISSOS A VENCER</div><strong>{money(cashflowMonths[0].projectedOutflow)}</strong><small>Contas, dívidas e faturas em aberto</small></article>
            <article className="metric-card"><div className="metric-label">RESULTADO PROJETADO</div><strong className={cashflowMonths[0].result>=0?"positive-text":"negative-text"}>{money(cashflowMonths[0].result)}</strong><small>Receitas − despesas − compromissos</small></article>
          </div>
          <div className="panel cashflow-chart-panel"><div className="panel-heading"><div><h3>Projeção dos próximos seis meses</h3><p>Receitas registradas versus saídas realizadas e compromissos ainda em aberto.</p></div></div>
            <div className="cashflow-chart">{cashflowMonths.map((m,i)=>{const out=m.expenses+m.projectedOutflow;const max=Math.max(1,...cashflowMonths.flatMap(x=>[x.income,x.expenses+x.projectedOutflow]));return <div className="cashflow-chart-column" key={isoDate(m.month)}><div className="cashflow-bars"><div className="cashflow-bar-group"><div className="cashflow-bar income" style={{height:(m.income/max*100)+"%"}} title={"Receitas registradas: "+money(m.income)}/><div className="cashflow-bar outflow" style={{height:(out/max*100)+"%"}} title={"Saídas + compromissos: "+money(out)}/></div></div><strong>{m.month.toLocaleDateString("pt-BR",{month:"short"}).replace(".","")}</strong><small className={m.result>=0?"positive-text":"negative-text"}>{money(m.result)}</small></div>})}</div>
            <div className="cashflow-legend"><span><i className="cashflow-income-dot"/> Receitas registradas</span><span><i className="cashflow-outflow-dot"/> Despesas + compromissos</span></div>
          </div>
          <div className="panel module-list"><div className="panel-heading"><div><h3>Detalhamento mensal</h3><p>Valores previstos não são lançamentos contábeis; só entram nas movimentações quando registrados como pagos.</p></div></div>
            {cashflowMonths.map(m=><div className="cashflow-month" key={isoDate(m.month)}><div className="cashflow-month-heading"><strong>{monthLabel(m.month)}</strong><span className={m.result>=0?"positive-text":"negative-text"}>Resultado: {money(m.result)}</span></div>
              <div className="cashflow-breakdown"><div><span>Receitas</span><b className="positive-text">{money(m.income)}</b></div><div><span>Despesas lançadas</span><b className="negative-text">{money(m.expenses)}</b></div><div><span>Contas recorrentes pendentes</span><b>{money(m.recurring)}</b></div><div><span>Parcelas de dívidas pendentes</span><b>{money(m.debts)}</b></div><div><span>Faturas de cartão em aberto</span><b>{money(m.invoices)}</b></div><div><span>Despesas avulsas pendentes</span><b>{money(m.pendingExpenses)}</b></div><div className="cashflow-total"><span>Total de compromissos</span><b>{money(m.projectedOutflow)}</b></div></div>
              {m.details.length>0?<div className="cashflow-detail-list">{m.details.map(d=><div key={d.id}><span>{d.title}<small>{d.kind} · vencimento {dateBR(d.dueOn)}</small></span><b>{money(d.amount)}</b></div>)}</div>:<p className="empty-inline">Nenhum compromisso futuro cadastrado para este mês.</p>}
            </div>)}
          </div>
        </>:<div className="empty-state"><strong>Sem dados suficientes para projetar</strong><p>Cadastre receitas, despesas, dívidas, faturas e contas recorrentes para preencher esta visão.</p></div>}
        <p className="form-hint">Importante: receitas futuras só são consideradas quando cadastradas com data futura. O saldo inicial das contas não é somado, pois não há uma data de referência de saldo conciliado. Valores projetados não substituem a conferência dos extratos.</p>
      </section> : activeView === "recurring" ? <section className="transactions-module">
        <div className="module-heading"><div><h2>Contas recorrentes</h2><p>Organize despesas fixas, vencimentos e pagamentos do mês selecionado.</p></div><button className="primary-button module-add" onClick={()=>{resetRecurringForm();setShowRecurringForm(true);}}><span>+</span> Nova conta recorrente</button></div>
        {message&&<p className="notice success">{message}</p>}{error&&<p className="notice error">{error}</p>}
        <div className="metric-grid budget-metrics">
          <article className="metric-card"><div className="metric-label">PREVISTO NO MÊS</div><strong>{money(recurringBills.filter(b=>b.active).reduce((s,b)=>s+(recurringDueDate(b,selectedMonth)?Number(b.amount):0),0))}</strong><small>{monthLabel(selectedMonth)}</small></article>
          <article className="metric-card"><div className="metric-label">PAGO</div><strong className="positive-text">{money(recurringOccurrences.reduce((s,o)=>s+Number(o.amount),0))}</strong><small>{recurringOccurrences.length} compromisso(s) pagos</small></article>
          <article className="metric-card"><div className="metric-label">PENDENTE</div><strong className="negative-text">{money(recurringBills.filter(b=>b.active).reduce((s,b)=>{const due=recurringDueDate(b,selectedMonth);if(!due)return s;const paid=recurringOccurrences.filter(o=>o.recurring_bill_id===b.id&&o.due_on===due).reduce((n,o)=>n+Number(o.amount),0);return s+Math.max(0,Number(b.amount)-paid);},0))}</strong><small>Saldo restante das contas do mês</small></article>
        </div>
        {showRecurringForm&&<form className="panel transaction-form" onSubmit={saveRecurringBill}>
          <div className="panel-heading"><div><h3>{editingRecurringId?"Editar conta recorrente":"Cadastrar conta recorrente"}</h3><p>O compromisso será projetado nos meses conforme a frequência escolhida.</p></div><button type="button" className="icon-button" onClick={resetRecurringForm}>×</button></div>
          <div className="transaction-form-grid">
            <label>Descrição<input value={recurringDescription} onChange={e=>setRecurringDescription(e.target.value)} required maxLength={140} placeholder="Ex.: Aluguel, internet, escola..."/></label>
            <label>Valor previsto (R$)<input type="number" min="0.01" step="0.01" value={recurringAmount} onChange={e=>setRecurringAmount(e.target.value)} required/></label>
            <label>Dia de vencimento<input type="number" min="1" max="31" value={recurringDueDay} onChange={e=>setRecurringDueDay(e.target.value)} required/></label>
            <label>Frequência<select value={recurringFrequency} onChange={e=>setRecurringFrequency(e.target.value as "monthly"|"quarterly"|"yearly")}><option value="monthly">Mensal</option><option value="quarterly">Trimestral</option><option value="yearly">Anual</option></select></label>
            <label>Categoria<select value={recurringCategory} onChange={e=>setRecurringCategory(e.target.value)}><option value="">Sem categoria</option>{categories.filter(c=>c.kind==="expense").map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
            <label>Conta para pagamento<select value={recurringAccount} onChange={e=>setRecurringAccount(e.target.value)}><option value="">Não informar</option>{accounts.filter(a=>a.active).map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
            <label>Início da recorrência<input type="date" value={recurringStartDate} onChange={e=>setRecurringStartDate(e.target.value)} required/></label>
            <label>Fim da recorrência<input type="date" value={recurringEndDate} onChange={e=>setRecurringEndDate(e.target.value)}/></label>
            <label className="checkbox-field"><input type="checkbox" checked={recurringAccumulateFuture} onChange={e=>setRecurringAccumulateFuture(e.target.checked)}/> Acumula parcelas futuras</label>
            <label className="notes-field">Observações<input value={recurringNotes} onChange={e=>setRecurringNotes(e.target.value)} maxLength={500} placeholder="Opcional"/></label>
          </div>
          <p className="form-hint">Ao registrar o pagamento, o app cria uma despesa nas movimentações e marca o compromisso como pago. Se o dia não existir em determinado mês, será usado o último dia daquele mês.</p>
          <div className="form-actions"><button type="button" className="secondary-button" onClick={resetRecurringForm}>Cancelar</button><button className="primary-button" disabled={busy||!recurringDescription.trim()}>{busy?"Salvando...":"Salvar conta"}</button></div>
        </form>}
        <div className="panel module-list">
          <div className="panel-heading"><div><h3>Compromissos de {monthLabel(selectedMonth)}</h3><p>Pagamentos previstos e situação no mês selecionado.</p></div></div>
          {recurringBills.filter(b=>b.active&&recurringDueDate(b,selectedMonth)).length ? recurringBills.filter(b=>b.active&&recurringDueDate(b,selectedMonth)).map(b=>{const due=recurringDueDate(b,selectedMonth)!;const paidRows=recurringOccurrences.filter(o=>o.recurring_bill_id===b.id&&o.due_on===due);const paidTotal=paidRows.reduce((sum,o)=>sum+Number(o.amount),0);const installmentOverride=recurringInstallmentOverrides.find(o=>o.source_id===b.id&&o.due_on===due);const dueAmount=Number(installmentOverride?.amount??b.amount);const remaining=Math.max(0,dueAmount-paidTotal);const category=categories.find(c=>c.id===b.category_id);const account=accounts.find(a=>a.id===b.account_id);return <div className="setting-row recurring-row" key={b.id}><div><strong>{b.description}</strong><span>Vencimento: {dateBR(due)} · {b.frequency==="monthly"?"Mensal":b.frequency==="quarterly"?"Trimestral":"Anual"} · {category?.name??"Sem categoria"}{account?" · "+account.name:""}</span><span>Devido: {money(dueAmount)} · Pago: {money(paidTotal)} · <b className={remaining>0?"negative-text":"positive-text"}>{remaining>0?"Pendente: "+money(remaining):"Pago"}</b></span></div><div className="row-actions">{remaining>0.009&&<button type="button" onClick={()=>{setRecurringPayBillId(b.id);setRecurringPayDueOn(due);setRecurringPayAmount(remaining.toFixed(2));}} disabled={busy}>Registrar pagamento</button>}<button type="button" onClick={()=>editRecurringBill(b)} disabled={busy}>Editar</button></div></div>;}):<div className="empty-state"><strong>Nenhuma conta prevista neste mês</strong><p>Cadastre contas fixas para visualizar os próximos vencimentos.</p></div>}
        </div>
        {recurringPayBillId&&<form className="panel transaction-form" onSubmit={e=>{e.preventDefault();const bill=recurringBills.find(b=>b.id===recurringPayBillId);if(bill)void markRecurringPaid(bill,recurringPayDueOn);}}><div className="panel-heading"><div><h3>Registrar pagamento da conta</h3><p>{recurringBills.find(b=>b.id===recurringPayBillId)?.description} · Vencimento {dateBR(recurringPayDueOn)}</p></div><button type="button" className="icon-button" onClick={()=>setRecurringPayBillId(null)}>×</button></div><div className="transaction-form-grid"><label>Valor pago (R$)<input type="number" min="0.01" step="0.01" value={recurringPayAmount} onChange={e=>setRecurringPayAmount(e.target.value)} required/></label></div><p className="form-hint">Você pode registrar mais de um pagamento. O saldo pendente será recalculado automaticamente.</p><div className="form-actions"><button type="button" className="secondary-button" onClick={()=>setRecurringPayBillId(null)}>Cancelar</button><button className="primary-button" disabled={busy}>Confirmar pagamento</button></div></form>}
        <div className="panel module-list"><div className="panel-heading"><div><h3>Cadastros recorrentes</h3><p>{recurringBills.length} conta(s), incluindo arquivadas.</p></div></div>{recurringBills.length?recurringBills.map(b=><div className="setting-row" key={b.id}><div><strong>{b.description}</strong><span>{money(Number(b.amount))} · Dia {b.due_day??"—"} · {b.frequency==="monthly"?"Mensal":b.frequency==="quarterly"?"Trimestral":"Anual"} · {b.active?"Ativa":"Arquivada"} · Início: {dateBR(b.start_date)}</span></div><div className="row-actions"><button type="button" onClick={()=>editRecurringBill(b)} disabled={busy}>Editar</button><button type="button" onClick={()=>toggleRecurringBill(b)} disabled={busy}>{b.active?"Arquivar":"Reativar"}</button></div></div>):<div className="empty-state"><strong>Nenhuma conta recorrente cadastrada</strong><p>Cadastre aluguel, escola, internet, seguros e outras despesas fixas.</p></div>}</div>
      </section> : activeView === "budget" ? <section className="transactions-module">
        <div className="module-heading"><div><h2>Orçamento familiar</h2><p>Defina limites mensais por categoria e acompanhe as despesas realizadas.</p></div><button className="primary-button module-add" onClick={()=>{resetBudgetForm();setBudgetCategory(categories.find(x=>x.kind==="expense")?.id??"");setShowBudgetForm(true);}} disabled={!categories.some(x=>x.kind==="expense")}><span>+</span> Novo orçamento</button></div>
        {message&&<p className="notice success">{message}</p>}{error&&<p className="notice error">{error}</p>}
        <div className="metric-grid budget-metrics"><article className="metric-card"><div className="metric-label">TOTAL PLANEJADO</div><strong>{money(budgets.reduce((s,b)=>s+Number(b.planned_amount),0))}</strong><small>{monthLabel(selectedMonth)}</small></article><article className="metric-card"><div className="metric-label">DESPESAS REALIZADAS</div><strong className="negative-text">{money(monthTransactions.filter(t=>t.kind==="expense").reduce((s,t)=>s+Number(t.amount),0))}</strong><small>Todos os lançamentos de despesa do mês</small></article><article className="metric-card"><div className="metric-label">SALDO DO ORÇAMENTO</div><strong className={budgets.reduce((s,b)=>s+Number(b.planned_amount),0)-budgets.reduce((s,b)=>{const spent=monthTransactions.filter(t=>t.kind==="expense"&&t.category_id===b.category_id).reduce((n,t)=>n+Number(t.amount),0);return s+spent;},0)>=0?"positive-text":"negative-text"}>{money(budgets.reduce((s,b)=>s+Number(b.planned_amount),0)-budgets.reduce((s,b)=>{const spent=monthTransactions.filter(t=>t.kind==="expense"&&t.category_id===b.category_id).reduce((n,t)=>n+Number(t.amount),0);return s+spent;},0))}</strong><small>Planejado menos realizado nas categorias orçadas</small></article></div>
        {!categories.some(x=>x.kind==="expense")&&<div className="panel empty-state"><strong>Cadastre categorias de despesas primeiro</strong><p>Para criar um orçamento, é necessário ter categorias de despesa cadastradas.</p></div>}
        {showBudgetForm&&<form className="panel transaction-form" onSubmit={saveBudget}><div className="panel-heading"><div><h3>{editingBudgetId?"Editar orçamento":"Definir orçamento mensal"}</h3><p>Referência: {monthLabel(selectedMonth)}. Cada categoria possui um limite para este mês.</p></div><button type="button" className="icon-button" onClick={resetBudgetForm}>×</button></div><div className="transaction-form-grid">
          <label>Categoria<select value={budgetCategory} onChange={e=>setBudgetCategory(e.target.value)} required><option value="">Selecione uma categoria</option>{categories.filter(x=>x.kind==="expense").map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
          <label>Valor planejado (R$)<input type="number" min="0" step="0.01" value={budgetAmount} onChange={e=>setBudgetAmount(e.target.value)} required placeholder="0,00"/></label>
          <label className="notes-field">Observações<input value={budgetNotes} onChange={e=>setBudgetNotes(e.target.value)} maxLength={500} placeholder="Opcional"/></label>
        </div><p className="form-hint">O orçamento não cria lançamentos. O realizado é calculado automaticamente a partir das despesas classificadas na categoria e no mês selecionado.</p><div className="form-actions"><button type="button" className="secondary-button" onClick={resetBudgetForm}>Cancelar</button><button className="primary-button" disabled={busy||!budgetCategory||budgetAmount===""}>{busy?"Salvando...":"Salvar orçamento"}</button></div></form>}
        <div className="panel module-list"><div className="panel-heading"><div><h3>Planejamento por categoria</h3><p>{monthLabel(selectedMonth)} · Valores realizados conforme os lançamentos categorizados</p></div><strong>{budgets.length} orçamento(s)</strong></div>
          {categories.filter(x=>x.kind==="expense").length?categories.filter(x=>x.kind==="expense").map(cat=>{const b=budgets.find(x=>x.category_id===cat.id);const planned=Number(b?.planned_amount??0);const spent=monthTransactions.filter(t=>t.kind==="expense"&&t.category_id===cat.id).reduce((s,t)=>s+Number(t.amount),0);const pct=planned>0?Math.min(100,spent/planned*100):0;const exceeded=planned>0&&spent>planned;return <div className="budget-row" key={cat.id}><div className="budget-row-top"><div><strong>{cat.name}</strong><span>{b?.notes||(b?"Limite mensal definido":"Sem orçamento definido")}</span></div><div className="budget-values"><b className={exceeded?"negative-text":""}>{money(spent)}</b><span>de {money(planned)}</span></div></div><div className="budget-track"><div className={"budget-progress"+(exceeded?" exceeded":"")} style={{width:pct+"%"}}/></div><div className="budget-row-bottom"><span>{planned>0?(exceeded?"Acima do limite em "+money(spent-planned):"Restam "+money(planned-spent)):"Cadastre um limite para acompanhar esta categoria"}</span><div className="row-actions">{b?<><button type="button" onClick={()=>editBudget(b)} disabled={busy}>Editar</button><button type="button" className="danger-action" onClick={()=>deleteBudget(b.id)} disabled={busy}>Excluir</button></>:<button type="button" onClick={()=>{resetBudgetForm();setBudgetCategory(cat.id);setShowBudgetForm(true);}} disabled={busy}>Definir limite</button>}</div></div></div>;}):<div className="empty-state"><strong>Nenhuma categoria de despesa</strong><p>Cadastre categorias para começar a planejar o orçamento familiar.</p></div>}
        </div>
      </section> : activeView === "debts" ? <section className="transactions-module">
        <div className="module-heading"><div><h2>Dívidas e acordos</h2><p>Cadastre empréstimos, financiamentos e acordos; acompanhe saldo e pagamentos.</p></div><button className="primary-button module-add" onClick={()=>{resetDebtForm();setShowDebtForm(true);}}><span>+</span> Nova dívida</button></div>
        {message&&<p className="notice success">{message}</p>}{error&&<p className="notice error">{error}</p>}
        <div className="metric-grid debt-metrics"><article className="metric-card"><div className="metric-label">SALDO DEVEDOR ATIVO</div><strong>{money(debts.filter(d=>d.active).reduce((s,d)=>s+Number(d.current_balance??0),0))}</strong><small>Saldo informado nos cadastros</small></article><article className="metric-card"><div className="metric-label">PARCELAS MENSAIS</div><strong>{money(debts.filter(d=>d.active).reduce((s,d)=>s+Number(d.monthly_amount??0),0))}</strong><small>Compromissos mensais cadastrados</small></article><article className="metric-card"><div className="metric-label">DÍVIDAS ATIVAS</div><strong>{debts.filter(d=>d.active).length}</strong><small>Credores e acordos em acompanhamento</small></article></div>
        {showDebtForm&&<form className="panel transaction-form" onSubmit={saveDebt}><div className="panel-heading"><div><h3>{editingDebtId?"Editar dívida ou acordo":"Cadastrar dívida ou acordo"}</h3><p>Informe os valores atuais conforme contrato ou extrato do credor.</p></div><button type="button" className="icon-button" onClick={resetDebtForm}>×</button></div><div className="transaction-form-grid">
          <label>Tipo<select value={debtType} onChange={e=>setDebtType(e.target.value)}><option value="loan">Empréstimo</option><option value="financing">Financiamento</option><option value="agreement">Acordo</option><option value="revolving_credit">Crédito rotativo</option><option value="installment_plan">Parcelamento</option><option value="other">Outro</option></select></label>
          <label>Credor / instituição<input value={debtCreditor} onChange={e=>setDebtCreditor(e.target.value)} required maxLength={120} placeholder="Ex.: Banco ou familiar"/></label>
          <label>Descrição<input value={debtDescription} onChange={e=>setDebtDescription(e.target.value)} required maxLength={160} placeholder="Ex.: Acordo cartão, consignado..."/></label>
          <label>Valor original (R$)<input type="number" min="0" step="0.01" value={debtOriginal} onChange={e=>setDebtOriginal(e.target.value)} placeholder="Opcional"/></label>
          <label>Saldo devedor atual (R$)<input type="number" min="0" step="0.01" value={debtBalanceInput} onChange={e=>setDebtBalanceInput(e.target.value)} placeholder="Opcional"/></label>
          <label>Parcela mensal (R$)<input type="number" min="0" step="0.01" value={debtMonthly} onChange={e=>setDebtMonthly(e.target.value)} placeholder="Opcional"/></label>
          <label>Juros ao ano (%)<input type="number" min="0" max="1000" step="0.001" value={debtInterestRate} onChange={e=>setDebtInterestRate(e.target.value)} placeholder="Informe conforme contrato (opcional)"/></label>
          <label>Dia de vencimento<input type="number" min="1" max="31" value={debtDueDay} onChange={e=>setDebtDueDay(e.target.value)} placeholder="1 a 31"/></label>
          <label>Data de início<input type="date" value={debtStartDate} onChange={e=>setDebtStartDate(e.target.value)}/></label>
          <label>Data final prevista<input type="date" value={debtEndDate} onChange={e=>setDebtEndDate(e.target.value)}/></label>
          <label className="notes-field">Observações<input value={debtNotes} onChange={e=>setDebtNotes(e.target.value)} maxLength={500} placeholder="Opcional"/></label>
        </div><p className="form-hint">O saldo atual será reduzido pela parte do pagamento destinada ao principal. Juros pagos ficam registrados separadamente.</p><div className="form-actions"><button type="button" className="secondary-button" onClick={resetDebtForm}>Cancelar</button><button className="primary-button" disabled={busy||!debtCreditor.trim()||!debtDescription.trim()}>{busy?"Salvando...":"Salvar dívida"}</button></div></form>}
        <div className="panel module-list"><div className="panel-heading"><div><h3>Dívidas cadastradas</h3><p>{debts.length} registro(s), incluindo arquivados</p></div></div>
          {debts.length?debts.map(d=><div className="setting-row debt-setting-row" key={d.id}><div><strong>{d.creditor} · {d.description}</strong><span>{({loan:"Empréstimo",financing:"Financiamento",agreement:"Acordo",revolving_credit:"Crédito rotativo",installment_plan:"Parcelamento",other:"Outro"} as Record<string,string>)[d.debt_type]||d.debt_type} · {d.active?"Ativa":"Arquivada"} · Vence dia {d.due_day??"—"}</span><span>Saldo: <b>{money(Number(d.current_balance??0))}</b> · Parcela: {money(Number(d.monthly_amount??0))}{Number(d.monthly_amount??0)>0?" · Parcelas restantes: "+Math.ceil(Number(d.current_balance??0)/Number(d.monthly_amount)): ""}{d.original_amount!=null&&Number(d.monthly_amount??0)>0?" de "+Math.ceil(Number(d.original_amount)/Number(d.monthly_amount))+" no total":""}{d.annual_interest_rate!=null?" · Juros a.a.: "+Number(d.annual_interest_rate).toLocaleString("pt-BR")+"%":""}{d.original_amount!=null?" · Original: "+money(Number(d.original_amount)):""}</span></div><div className="row-actions">{d.active&&<button type="button" onClick={()=>{setPaymentDebtId(d.id);setDebtPaymentTotal("");setDebtPaymentInterest("0");setDebtPaymentAccount("");setDebtPaymentDate(isoDate(new Date()));}} disabled={busy||Number(d.current_balance??0)<=0}>Registrar pagamento</button>}<button type="button" onClick={()=>editDebt(d)} disabled={busy}>Editar</button><button type="button" onClick={()=>toggleDebt(d)} disabled={busy}>{d.active?"Arquivar":"Reativar"}</button></div></div>):<div className="empty-state"><strong>Nenhuma dívida cadastrada</strong><p>Cadastre seus empréstimos, financiamentos, acordos e parcelamentos para acompanhar os saldos.</p></div>}
        </div>
        {paymentDebtId&&<form className="panel transaction-form" onSubmit={registerDebtPayment}><div className="panel-heading"><div><h3>Registrar pagamento</h3><p>{debts.find(d=>d.id===paymentDebtId)?.creditor} · Saldo atual {money(Number(debts.find(d=>d.id===paymentDebtId)?.current_balance??0))}</p></div><button type="button" className="icon-button" onClick={()=>setPaymentDebtId(null)}>×</button></div><div className="transaction-form-grid">
          <label>Valor total pago (R$)<input type="number" min="0.01" step="0.01" value={debtPaymentTotal} onChange={e=>setDebtPaymentTotal(e.target.value)} required/></label>
          <label>Parte referente a juros (R$)<input type="number" min="0" step="0.01" value={debtPaymentInterest} onChange={e=>setDebtPaymentInterest(e.target.value)} required/></label>
          <label>Data do pagamento<input type="date" value={debtPaymentDate} onChange={e=>setDebtPaymentDate(e.target.value)} required/></label>
          <label>Conta de origem<select value={debtPaymentAccount} onChange={e=>setDebtPaymentAccount(e.target.value)}><option value="">Não informar</option>{accounts.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
          <label className="notes-field">Observações<input value={debtPaymentNotes} onChange={e=>setDebtPaymentNotes(e.target.value)} maxLength={500} placeholder="Opcional"/></label>
        </div><p className="form-hint">Amortização do principal: {money(Math.max(0,Number(debtPaymentTotal||0)-Number(debtPaymentInterest||0)))}. Apenas essa parte reduz o saldo devedor.</p><div className="form-actions"><button type="button" className="secondary-button" onClick={()=>setPaymentDebtId(null)}>Cancelar</button><button className="primary-button" disabled={busy}>Confirmar pagamento</button></div></form>}
        <div className="panel module-list"><div className="panel-heading"><div><h3>Histórico de pagamentos</h3><p>Registros mais recentes primeiro</p></div></div>{debtPayments.length?debtPayments.map(p=>{const d=debts.find(x=>x.id===p.debt_id);return <div className="setting-row" key={p.id}><div><strong>{d?d.creditor+" · "+d.description:"Dívida"}</strong><span>{dateBR(p.paid_on)} · Total: {money(Number(p.amount))} · Principal: {money(Number(p.principal_amount??p.amount))} · Juros: {money(Number(p.interest_amount??0))}{p.notes?" · "+p.notes:""}</span></div></div>;}):<div className="empty-state"><strong>Nenhum pagamento registrado</strong><p>Os pagamentos realizados serão exibidos aqui.</p></div>}</div>
      </section> : activeView === "cards" ? <section className="transactions-module">
        <div className="module-heading"><div><h2>Cartões e faturas</h2><p>Controle limites, vencimentos, encargos e pagamentos das faturas.</p></div><button className="primary-button module-add" onClick={()=>{resetCardForm();setShowCardForm(true);}}><span>+</span> Novo cartão</button></div>
        {message&&<p className="notice success">{message}</p>}{error&&<p className="notice error">{error}</p>}
        {showCardForm&&<form className="panel transaction-form" onSubmit={saveCard}><div className="panel-heading"><div><h3>{editingCardId?"Editar cartão":"Cadastrar cartão"}</h3><p>Não informe número completo, validade ou código de segurança do cartão.</p></div><button type="button" className="icon-button" onClick={resetCardForm}>×</button></div><div className="transaction-form-grid"><label>Nome do cartão<input value={cardName} onChange={e=>setCardName(e.target.value)} required maxLength={80} placeholder="Ex.: Cartão principal"/></label><label>Banco / emissor<input value={cardIssuer} onChange={e=>setCardIssuer(e.target.value)} maxLength={80} placeholder="Ex.: Itaú"/></label><label>Limite (R$)<input type="number" min="0" step="0.01" value={cardLimit} onChange={e=>setCardLimit(e.target.value)} placeholder="Opcional"/></label><label>Dia de fechamento<input type="number" min="1" max="31" value={cardClosingDay} onChange={e=>setCardClosingDay(e.target.value)} placeholder="1 a 31"/></label><label>Dia de vencimento<input type="number" min="1" max="31" value={cardDueDay} onChange={e=>setCardDueDay(e.target.value)} placeholder="1 a 31"/></label><label>Conta para pagamento<select value={cardAccount} onChange={e=>setCardAccount(e.target.value)}><option value="">Não vinculada</option>{accounts.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label></div><div className="form-actions"><button type="button" className="secondary-button" onClick={resetCardForm}>Cancelar</button><button className="primary-button" disabled={busy||!cardName.trim()}>{busy?"Salvando...":"Salvar cartão"}</button></div></form>}
        <div className="panel module-list"><div className="panel-heading"><div><h3>Cartões cadastrados</h3><p>{cards.length} cartão(ões)</p></div></div>{cards.length?cards.map(x=><div className="setting-row" key={x.id}><div><strong>{x.name}</strong><span>{x.issuer||"Emissor não informado"} · Limite: {x.credit_limit==null?"Não informado":money(Number(x.credit_limit))} · Fecha dia {x.closing_day??"—"} · Vence dia {x.due_day??"—"} · {x.active?"Ativo":"Inativo"}</span></div><div className="row-actions"><button type="button" onClick={()=>editCard(x)} disabled={busy}>Editar</button><button type="button" onClick={()=>toggleCard(x)} disabled={busy}>{x.active?"Arquivar":"Reativar"}</button></div></div>):<div className="empty-state"><strong>Nenhum cartão cadastrado</strong><p>Cadastre um cartão para começar a acompanhar suas faturas.</p></div>}</div>
        <div className="module-heading"><div><h2>Faturas</h2><p>Registre o valor original e acompanhe o saldo após pagamentos e encargos.</p></div><button className="primary-button module-add" onClick={()=>{setEditingInvoiceId(null);setShowInvoiceForm(v=>!v);setInvoiceCardId(cards.find(x=>x.active)?.id??"");}} disabled={!cards.some(x=>x.active)}><span>+</span> Nova fatura</button></div>
        {showInvoiceForm&&<form className="panel transaction-form" onSubmit={createInvoice}><div className="transaction-form-grid"><label>Cartão<select value={invoiceCardId} onChange={e=>setInvoiceCardId(e.target.value)} required><option value="">Selecione</option>{cards.filter(x=>x.active).map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label><label>Mês de referência<input type="month" value={invoiceReferenceMonth.slice(0,7)} onChange={e=>setInvoiceReferenceMonth(e.target.value+"-01")} required/></label><label>Vencimento<input type="date" value={invoiceDueOn} onChange={e=>setInvoiceDueOn(e.target.value)} required/></label><label>Valor original (R$)<input type="number" min="0" step="0.01" value={invoiceAmount} onChange={e=>setInvoiceAmount(e.target.value)} required/></label></div><div className="form-actions"><button type="button" className="secondary-button" onClick={()=>{setShowInvoiceForm(false);setEditingInvoiceId(null);}}>Cancelar</button><button className="primary-button" disabled={busy}>Salvar fatura</button></div></form>}
        <div className="panel module-list"><div className="panel-heading"><div><h3>Faturas em aberto</h3><p>Saldo considera valor original, encargos e pagamentos já registrados.</p></div><strong>{money(invoices.reduce((s,x)=>s+x.outstanding,0))}</strong></div>{invoices.length?invoices.map(x=><div className="setting-row" key={x.id}><div><strong>{x.cardName} · {x.reference_month.slice(0,7)}</strong><span>Vencimento: {dateBR(x.due_on)} · Total: {money(x.totalAmount)} · Pago: {money(x.paidAmount)} · Saldo: {money(x.outstanding)}</span></div><div className="row-actions"><button type="button" onClick={()=>{setEditingInvoiceId(x.id);setInvoiceCardId(x.credit_card_id);setInvoiceReferenceMonth(x.reference_month);setInvoiceDueOn(x.due_on);setInvoiceAmount(String(x.original_amount));setShowInvoiceForm(true);}} disabled={busy}>Editar valor</button><button type="button" onClick={()=>{setPaymentInvoiceId(x.id);setPaymentAmount(x.outstanding.toFixed(2));setPaymentAccount(cards.find(c=>c.id===x.credit_card_id)?.account_id??"");setChargeInvoiceId(null);}} disabled={busy}>Registrar pagamento</button><button type="button" onClick={()=>{setChargeInvoiceId(x.id);setPaymentInvoiceId(null);}} disabled={busy}>Adicionar encargo</button></div></div>):<div className="empty-state"><strong>Nenhuma fatura em aberto</strong><p>Cadastre uma fatura para acompanhar o pagamento.</p></div>}</div>
        <div className="panel module-list"><div className="panel-heading"><div><h3>Histórico de pagamentos das faturas</h3><p>Pagamentos vinculados às movimentações financeiras.</p></div><strong>{money(invoicePaymentRows.reduce((s,p)=>s+Number(p.amount),0))}</strong></div>{invoicePaymentRows.length?invoicePaymentRows.map(p=><div className="setting-row" key={p.id}><div><strong>{p.cardName} · {p.reference_month.slice(0,7)}</strong><span>{dateBR(p.paid_on)} · Pago: {money(Number(p.amount))} · {p.transaction_id?"Vinculado às movimentações":"Registro antigo sem vínculo"}</span></div><div className="row-actions"><button type="button" className="danger-action" onClick={()=>void removeInvoicePayment(p)} disabled={busy}>Excluir pagamento</button></div></div>):<div className="empty-state"><strong>Nenhum pagamento registrado</strong><p>Os pagamentos das faturas aparecerão aqui.</p></div>}</div>
         {paymentInvoiceId&&<form className="panel transaction-form" onSubmit={registerPayment}><div className="panel-heading"><h3>Registrar pagamento</h3><button type="button" className="icon-button" onClick={()=>setPaymentInvoiceId(null)}>×</button></div><div className="transaction-form-grid"><label>Valor pago (R$)<input type="number" min="0.01" step="0.01" value={paymentAmount} onChange={e=>setPaymentAmount(e.target.value)} required/></label><label>Data do pagamento<input type="date" value={paymentDate} onChange={e=>setPaymentDate(e.target.value)} required/></label><label>Conta de origem<select value={paymentAccount} onChange={e=>setPaymentAccount(e.target.value)}><option value="">Não informar</option>{accounts.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label></div><div className="form-actions"><button type="button" className="secondary-button" onClick={()=>setPaymentInvoiceId(null)}>Cancelar</button><button className="primary-button" disabled={busy}>Confirmar pagamento</button></div></form>}
        {chargeInvoiceId&&<form className="panel transaction-form" onSubmit={registerCharge}><div className="panel-heading"><h3>Adicionar encargo</h3><button type="button" className="icon-button" onClick={()=>setChargeInvoiceId(null)}>×</button></div><div className="transaction-form-grid"><label>Tipo<select value={chargeType} onChange={e=>setChargeType(e.target.value)}><option value="interest">Juros</option><option value="iof">IOF</option><option value="fine">Multa</option><option value="fee">Tarifa</option><option value="other">Outro</option></select></label><label>Descrição<input value={chargeDescription} onChange={e=>setChargeDescription(e.target.value)} required maxLength={120}/></label><label>Valor (R$)<input type="number" min="0.01" step="0.01" value={chargeAmount} onChange={e=>setChargeAmount(e.target.value)} required/></label><label>Data<input type="date" value={chargeDate} onChange={e=>setChargeDate(e.target.value)} required/></label></div><div className="form-actions"><button type="button" className="secondary-button" onClick={()=>setChargeInvoiceId(null)}>Cancelar</button><button className="primary-button" disabled={busy}>Adicionar encargo</button></div></form>}
      </section> : activeView === "accounts" || activeView === "categories" ? <section className="transactions-module">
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
            <label>Data do lançamento<input type="date" value={transactionDate} onChange={e=>setTransactionDate(e.target.value)} required/></label>
            {transactionKind==="expense" && <><label>Vencimento<input type="date" value={transactionDueOn} onChange={e=>setTransactionDueOn(e.target.value)} required/></label><label>Situação<select value={transactionPaymentStatus} onChange={e=>setTransactionPaymentStatus(e.target.value as "paid"|"pending"|"partial")}><option value="paid">Paga</option><option value="pending">Pendente</option><option value="partial">Parcialmente paga</option></select></label>{transactionPaymentStatus==="partial"&&<label>Valor já pago (R$)<input type="number" min="0" max={transactionAmount||undefined} step="0.01" value={transactionPaidAmount} onChange={e=>setTransactionPaidAmount(e.target.value)} required/></label>}</>}
            <label>Categoria<select value={transactionCategory} onChange={e=>setTransactionCategory(e.target.value)}><option value="">Sem categoria</option>{categories.filter(c=>c.kind===transactionKind).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
            <label>Conta<select value={transactionAccount} onChange={e=>setTransactionAccount(e.target.value)}><option value="">Não informar</option>{accounts.filter(a=>a.active).map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
            <label className="notes-field">Observações<input value={transactionNotes} onChange={e=>setTransactionNotes(e.target.value)} maxLength={500} placeholder="Opcional"/></label>
          </div>
          {categories.filter(c=>c.kind===transactionKind).length===0 && <p className="form-hint">Ainda não há categorias deste tipo cadastradas. Você pode salvar sem categoria; a gestão de categorias será incluída na próxima evolução.</p>}
          <div className="form-actions"><button type="button" className="secondary-button" onClick={resetTransactionForm}>Cancelar</button><button className="primary-button" disabled={busy}>{busy?"Salvando...":editingTransactionId?"Salvar alterações":"Salvar lançamento"}</button></div>
        </form>}
        <div className="metric-grid budget-metrics transaction-type-metrics">
          <article role="button" tabIndex={0} aria-pressed={transactionFilter==="income"} onClick={()=>setTransactionFilter(current=>current==="income"?"all":"income")} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();setTransactionFilter(current=>current==="income"?"all":"income");}}} className={"metric-card metric-card-clickable"+(transactionFilter==="income"?" metric-card-selected":"")}><div className="metric-label">RECEITA <span className="metric-icon income-icon"><TrendingUp size={17}/></span></div><strong className="positive-text">{money(transactions.filter(t=>t.occurred_on>=isoDate(selectedMonth)&&t.occurred_on<isoDate(new Date(selectedMonth.getFullYear(),selectedMonth.getMonth()+1,1))&&t.kind==="income").reduce((sum,t)=>sum+Number(t.amount),0))}</strong><small>{transactions.filter(t=>t.occurred_on>=isoDate(selectedMonth)&&t.occurred_on<isoDate(new Date(selectedMonth.getFullYear(),selectedMonth.getMonth()+1,1))&&t.kind==="income").length} lançamento(s) · Clique para filtrar</small></article>
          <article role="button" tabIndex={0} aria-pressed={transactionFilter==="expense"} onClick={()=>setTransactionFilter(current=>current==="expense"?"all":"expense")} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();setTransactionFilter(current=>current==="expense"?"all":"expense");}}} className={"metric-card metric-card-clickable"+(transactionFilter==="expense"?" metric-card-selected":"")}><div className="metric-label">DESPESA <span className="metric-icon expense-icon"><TrendingDown size={17}/></span></div><strong className="negative-text">{money(transactions.filter(t=>t.occurred_on>=isoDate(selectedMonth)&&t.occurred_on<isoDate(new Date(selectedMonth.getFullYear(),selectedMonth.getMonth()+1,1))&&t.kind==="expense").reduce((sum,t)=>sum+Number(t.amount),0))}</strong><small>{transactions.filter(t=>t.occurred_on>=isoDate(selectedMonth)&&t.occurred_on<isoDate(new Date(selectedMonth.getFullYear(),selectedMonth.getMonth()+1,1))&&t.kind==="expense").length} lançamento(s) · Clique para filtrar</small></article>
        </div>
        <div className="panel transaction-filters"><label>Buscar<input value={transactionSearch} onChange={e=>setTransactionSearch(e.target.value)} placeholder="Buscar pela descrição"/></label><div className="filter-total"><span>{transactionFilter==="income"?"Total de receitas":transactionFilter==="expense"?"Total de despesas":"Saldo no período"}</span><strong>{money(moduleTransactions.reduce((sum,t)=>sum+(t.kind==="income"?1:-1)*Number(t.amount),0))}</strong></div></div>
        {dashboardLoading ? <div className="dashboard-loading"><div className="spinner"/>Carregando lançamentos...</div> : <div className="panel module-list">
          <div className="panel-heading"><div><h3>{monthLabel(selectedMonth)}</h3><p>{moduleTransactions.length} lançamento(s) encontrados</p></div></div>
          {moduleTransactions.length ? <div className="transaction-table"><div className="transaction-head"><span>DESCRIÇÃO</span><span>CATEGORIA</span><span>DATA</span><span>VALOR</span><span>AÇÕES</span></div>{moduleTransactions.map(t=><div className="transaction-row module-transaction-row" key={t.id}><div className="transaction-description"><span className={"transaction-symbol "+t.kind}>{t.kind==="income"?<ArrowDownLeft size={16}/>:<ArrowUpRight size={16}/>}</span><strong>{t.description}</strong></div><span className="transaction-category">{t.category_id?categoryMap.get(t.category_id)??"Sem categoria":"Sem categoria"}</span><span className="transaction-date">{dateBR(t.occurred_on)}</span><strong className={t.kind==="income"?"positive-text":"negative-text"}>{t.kind==="expense"?"−":"+"} {money(Number(t.amount))}</strong><div className="row-actions"><button type="button" onClick={()=>openEditTransaction(t)} disabled={busy}>Editar</button><button type="button" className="danger-action" onClick={()=>removeTransaction(t.id)} disabled={busy}>Excluir</button></div></div>)}</div> : <div className="empty-state"><div className="empty-icon"><Wallet size={22}/></div><strong>Nenhum lançamento neste período</strong><p>Use “Novo lançamento” para registrar a primeira receita ou despesa.</p></div>}
        </div>}
      </section> : <>
      {dashboardError&&<div className="dashboard-alert"><AlertCircle size={17}/>{dashboardError}</div>}
      {dashboardLoading?<div className="dashboard-loading"><div className="spinner"/><span>Atualizando seus números...</span></div>:<>
        <section className="metric-grid">
          <article role="button" tabIndex={0} aria-pressed={overviewFilter==="all"} onClick={()=>setOverviewFilter(current=>current==="all"?"recent":"all")} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();setOverviewFilter(current=>current==="all"?"recent":"all");}}} className={"metric-card balance-card metric-card-clickable"+(overviewFilter==="all"?" metric-card-selected":"")}><div className="metric-label">SALDO DO MÊS <span><Wallet size={17}/></span></div><strong>{money(balance)}</strong><small>{monthLabel(selectedMonth)} · Clique para filtrar</small><div className="metric-foot"><span className={balance>=0?"positive-text":"negative-text"}>{balance>=0?"Resultado positivo":"Resultado negativo"}</span><span>Receitas − despesas</span></div></article>
          <article role="button" tabIndex={0} aria-pressed={overviewFilter==="income"} onClick={()=>setOverviewFilter(current=>current==="income"?"recent":"income")} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();setOverviewFilter(current=>current==="income"?"recent":"income");}}} className={"metric-card metric-card-clickable"+(overviewFilter==="income"?" metric-card-selected":"")}><div className="metric-label">RECEITAS <span className="metric-icon income-icon"><TrendingUp size={17}/></span></div><strong className="positive-text">{money(income)}</strong><small>Entradas registradas no mês · Clique para filtrar</small><div className="metric-foot"><span>+ {monthTransactions.filter(t=>t.kind==="income").length} lançamentos</span></div></article>
          <article role="button" tabIndex={0} aria-pressed={overviewFilter==="expense"} onClick={()=>setOverviewFilter(current=>current==="expense"?"recent":"expense")} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();setOverviewFilter(current=>current==="expense"?"recent":"expense");}}} className={"metric-card metric-card-clickable"+(overviewFilter==="expense"?" metric-card-selected":"")}><div className="metric-label">DESPESAS <span className="metric-icon expense-icon"><TrendingDown size={17}/></span></div><strong className="negative-text">{money(expenses)}</strong><small>Saídas registradas no mês · Clique para filtrar</small><div className="metric-foot"><span>− {monthTransactions.filter(t=>t.kind==="expense").length} lançamentos</span></div></article>
          <article role="button" tabIndex={0} aria-pressed={overviewFilter==="debts"} onClick={()=>setOverviewFilter(current=>current==="debts"?"recent":"debts")} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();setOverviewFilter(current=>current==="debts"?"recent":"debts");}}} className={"metric-card metric-card-clickable"+(overviewFilter==="debts"?" metric-card-selected":"")}><div className="metric-label">DÍVIDAS ATIVAS <span className="metric-icon debt-icon"><ReceiptText size={17}/></span></div><strong>{money(debtBalance)}</strong><small>{debts.length} compromissos cadastrados · Clique para filtrar</small><div className="metric-foot"><span>Parcelas mensais: {money(monthlyDebtPayments)}</span></div></article>
        </section>
        <section className="overview-grid"><article className="panel chart-panel"><div className="panel-heading"><div><h3>Fluxo financeiro</h3><p>Receitas e despesas nos últimos seis meses</p></div><span className="legend"><i className="legend-income"/> Receitas <i className="legend-expense"/> Despesas</span></div><div className="chart-area">{chartMonths.map((m)=>{const start=isoDate(m);const end=isoDate(new Date(m.getFullYear(),m.getMonth()+1,1));const rows=transactions.filter(t=>t.occurred_on>=start&&t.occurred_on<end);const inc=rows.filter(t=>t.kind==="income").reduce((s,t)=>s+Number(t.amount),0);const exp=rows.filter(t=>t.kind==="expense").reduce((s,t)=>s+Number(t.amount),0);return <div className="chart-column" key={start}><div className="bar-pair"><div className="bar-track"><div className="bar income-bar" style={{height:(inc?Math.max(4,inc/maxChart*100):0)+"%"}} title={"Receitas: "+money(inc)}/></div><div className="bar-track"><div className="bar expense-bar" style={{height:(exp?Math.max(4,exp/maxChart*100):0)+"%"}} title={"Despesas: "+money(exp)}/></div></div><span>{m.toLocaleDateString("pt-BR",{month:"short"}).replace(".","")}</span></div>})}</div><div className="chart-foot"><span>Comparativo mensal em R$</span><span>Atualizado automaticamente</span></div></article>
          <article className="panel invoice-panel"><div className="panel-heading"><div><h3>Faturas em aberto</h3><p>Saldo ainda não pago</p></div><CreditCard size={19}/></div><div className="invoice-total">{money(outstandingInvoices)}</div>{invoices.length?<div className="invoice-list">{invoices.slice(0,4).map(i=><div className="invoice-row" key={i.id}><div><strong>{i.cardName}</strong><span>Vencimento {dateBR(i.due_on)}</span></div><b>{money(i.outstanding)}</b></div>)}</div>:<div className="empty-inline">Nenhuma fatura em aberto cadastrada.</div>}</article></section>
        <section className="panel transactions-panel"><div className="panel-heading"><div><h3>{overviewFilter==="debts"?"Dívidas vinculadas ao indicador":overviewFilter==="all"?"Movimentações do mês":overviewFilter==="income"?"Receitas do mês":overviewFilter==="expense"?"Despesas do mês":"Movimentações recentes"}</h3><p>{overviewFilter==="recent"?"Últimos lançamentos registrados":overviewFilter==="debts"?"Compromissos e saldos devedores cadastrados":monthLabel(selectedMonth)+" · Lançamentos associados ao indicador selecionado"}</p></div><div className="row-actions">{overviewFilter!=="recent"&&<button type="button" className="text-button" onClick={()=>setOverviewFilter("recent")}>Limpar filtro</button>}<span className="view-note">{overviewFilter==="recent"?"Exibindo até 7 registros":overviewFilter==="debts"?debts.length+" compromisso(s)":overviewTransactions.length+" lançamento(s)"}</span></div></div>{overviewFilter==="debts"?(debts.length?<div className="debt-summary-list">{debts.map(d=><div className="debt-row" key={d.id}><div><strong>{d.creditor}</strong><span>{d.description}</span></div><div><b>{money(Number(d.current_balance??0))}</b><small>Parcela: {money(Number(d.monthly_amount??0))}</small></div></div>)}</div>:<div className="empty-state"><strong>Nenhuma dívida cadastrada</strong><p>Não há compromissos ativos para exibir.</p></div>):overviewTransactions.length?<div className="transaction-table"><div className="transaction-head"><span>DESCRIÇÃO</span><span>CATEGORIA</span><span>DATA</span><span>VALOR</span></div>{overviewTransactions.map(t=><div className="transaction-row" key={t.id}><div className="transaction-description"><span className={"transaction-symbol "+t.kind}>{t.kind==="income"?<ArrowDownLeft size={16}/>:t.kind==="expense"?<ArrowUpRight size={16}/>:<ArrowRight size={16}/>}</span><strong>{t.description}</strong></div><span className="transaction-category">{t.category_id?categoryMap.get(t.category_id)??"Sem categoria":"Sem categoria"}</span><span className="transaction-date">{dateBR(t.occurred_on)}</span><strong className={t.kind==="income"?"positive-text":t.kind==="expense"?"negative-text":""}>{t.kind==="expense"?"−":t.kind==="income"?"+":""} {money(Number(t.amount))}</strong></div>)}</div>:<div className="empty-state"><div className="empty-icon"><Wallet size={22}/></div><strong>{overviewFilter==="recent"?"Seu painel está pronto para começar":"Nenhum lançamento encontrado"}</strong><p>{overviewFilter==="recent"?"Quando cadastrarmos suas receitas e despesas, os indicadores e gráficos serão preenchidos automaticamente.":"Não há lançamentos para o indicador selecionado neste mês."}</p></div>}</section>
        <section className="dashboard-bottom"><div className="panel debt-summary"><div className="panel-heading"><div><h3>Compromissos financeiros</h3><p>Resumo das dívidas cadastradas</p></div><ReceiptText size={19}/></div>{debts.length?debts.slice(0,4).map(d=><div className="debt-row" key={d.id}><div><strong>{d.creditor}</strong><span>{d.description}</span></div><div><b>{money(Number(d.current_balance??0))}</b><small>Parcela: {money(Number(d.monthly_amount??0))}</small></div></div>):<div className="empty-inline">Nenhuma dívida cadastrada. Em breve você poderá registrar empréstimos, financiamentos e acordos.</div>}</div><div className="panel guidance-panel"><div className="guidance-icon"><HeartHandshake size={22}/></div><h3>Organização em conjunto</h3><p>Você e os demais membros da família compartilham o mesmo painel. Cada lançamento fica disponível para todos os integrantes autorizados.</p><div className="guidance-security"><ShieldCheck size={16}/> Ambiente familiar protegido</div></div></section>
      </>}</>}</div><footer className="dashboard-footer">Finanças da Família · Dados compartilhados com segurança · Valores em reais (R$)</footer></section>
  </main>;
}
