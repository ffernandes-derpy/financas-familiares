import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { ArrowRight, CheckCircle2, Copy, HeartHandshake, LogOut, ShieldCheck, Wallet } from "lucide-react";
import { isSupabaseConfigured, supabase } from "./supabase";

type Family = { id: string; name: string };
type Membership = { family_id: string; role: "owner" | "member" };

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

  useEffect(() => {
    if (!client) { setLoading(false); return; }
    let alive = true;
    client.auth.getSession().then(({ data }) => {
      if (alive) { setSession(data.session); setLoading(false); }
    });
    const { data: listener } = client.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setMessage("");
      setError("");
    });
    return () => { alive = false; listener.subscription.unsubscribe(); };
  }, []);

  useEffect(() => {
    if (!client || !session?.user) {
      setFamily(null); setRole(null); return;
    }
    let alive = true;
    const loadFamily = async () => {
      setLoading(true);
      const { data: memberships, error: membershipError } = await client
        .from("family_members").select("family_id,role").eq("user_id", session.user.id);
      if (!alive) return;
      if (membershipError) { setError(membershipError.message); setLoading(false); return; }
      const member = (memberships ?? [])[0] as Membership | undefined;
      if (!member) { setFamily(null); setRole(null); setLoading(false); return; }
      const { data: familyData, error: familyError } = await client
        .from("families").select("id,name").eq("id", member.family_id).maybeSingle();
      if (!alive) return;
      if (familyError) setError(familyError.message);
      setFamily(familyData as Family | null);
      setRole(member.role);
      setLoading(false);
    };
    void loadFamily();
    return () => { alive = false; };
  }, [session?.user?.id]);

  const handleAuth = async (event: FormEvent) => {
    event.preventDefault();
    if (!client) return;
    setBusy(true); setError(""); setMessage("");
    try {
      if (mode === "signup") {
        const { data, error: authError } = await client.auth.signUp({
          email: email.trim(), password,
          options: {
            data: { full_name: fullName.trim() },
            emailRedirectTo: window.location.origin,
          },
        });
        if (authError) throw authError;
        if (!data.session) setMessage("Cadastro recebido. Confirme seu e-mail pelo link enviado para entrar no aplicativo.");
        else setMessage("Conta criada. Agora vamos configurar a família.");
      } else {
        const { error: authError } = await client.auth.signInWithPassword({ email: email.trim(), password });
        if (authError) throw authError;
      }
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível autenticar."); }
    finally { setBusy(false); }
  };

  const createFamily = async (event: FormEvent) => {
    event.preventDefault();
    if (!client || !session?.user) return;
    setBusy(true); setError("");
    const { error: createError } = await client.from("families").insert({ name: familyName.trim() });
    if (createError) setError(createError.message);
    else {
      setMessage("Família criada. Seu usuário foi registrado como administrador.");
      const { data: memberships } = await client.from("family_members").select("family_id,role").eq("user_id", session.user.id);
      const membership = memberships?.[0] as Membership | undefined;
      if (membership) {
        const { data } = await client.from("families").select("id,name").eq("id", membership.family_id).maybeSingle();
        setFamily(data as Family | null); setRole(membership.role);
      }
    }
    setBusy(false);
  };

  const createInvite = async (event: FormEvent) => {
    event.preventDefault();
    if (!client) return;
    setBusy(true); setError(""); setMessage("");
    const { data, error: inviteError } = await client.rpc("create_family_invitation", { invited_email: inviteEmail.trim() });
    if (inviteError) setError(inviteError.message);
    else { setInviteToken(data as string); setMessage("Convite criado. Compartilhe o código com a pessoa convidada."); }
    setBusy(false);
  };

  const acceptInvite = async (event: FormEvent) => {
    event.preventDefault();
    if (!client) return;
    setBusy(true); setError(""); setMessage("");
    const { data, error: acceptError } = await client.rpc("accept_family_invitation", { invitation_token: acceptToken.trim() });
    if (acceptError) setError(acceptError.message);
    else {
      const joined = (data as { family_id: string; family_name: string }[] | null)?.[0];
      setMessage(joined ? `Você entrou na família ${joined.family_name}.` : "Convite aceito.");
      const { data: memberships } = await client.from("family_members").select("family_id,role").eq("user_id", session.user.id);
      const member = memberships?.[0] as Membership | undefined;
      if (member) {
        const { data: familyData } = await client.from("families").select("id,name").eq("id", member.family_id).maybeSingle();
        setFamily(familyData as Family | null); setRole(member.role);
      }
    }
    setBusy(false);
  };

  if (!isSupabaseConfigured || !client) return (
    <main className="auth-shell"><section className="auth-card"><Wallet size={30}/><h1>Finanças da Família</h1><p>Configure as variáveis do Supabase para ativar o aplicativo.</p></section></main>
  );

  if (loading) return <main className="auth-shell"><section className="auth-card"><div className="spinner"/><p>Carregando seu acesso...</p></section></main>;

  if (!session) return (
    <main className="auth-shell">
      <section className="auth-card">
        <div className="brand-mark"><Wallet size={25}/></div>
        <span className="eyebrow">ORGANIZAÇÃO FINANCEIRA FAMILIAR</span>
        <h1>{mode === "signin" ? "Bem-vindo de volta" : "Crie seu acesso"}</h1>
        <p className="muted">Um espaço privado e compartilhado para organizar as finanças da família.</p>
        <form onSubmit={handleAuth} className="form-stack">
          {mode === "signup" && <label>Seu nome<input value={fullName} onChange={e=>setFullName(e.target.value)} required placeholder="Nome completo"/></label>}
          <label>E-mail<input type="email" value={email} onChange={e=>setEmail(e.target.value)} required autoComplete="email" placeholder="voce@exemplo.com"/></label>
          <label>Senha<input type="password" value={password} onChange={e=>setPassword(e.target.value)} required minLength={8} autoComplete={mode==="signin"?"current-password":"new-password"} placeholder="Mínimo de 8 caracteres"/></label>
          <button className="primary-button" disabled={busy}>{busy ? "Aguarde..." : mode === "signin" ? "Entrar" : "Criar conta"}<ArrowRight size={17}/></button>
        </form>
        <button className="text-button" onClick={()=>{setMode(mode==="signin"?"signup":"signin");setError("");setMessage("");}}>
          {mode === "signin" ? "Ainda não tem acesso? Criar conta" : "Já tem uma conta? Entrar"}
        </button>
        {message && <p className="notice success">{message}</p>}
        {error && <p className="notice error">{error}</p>}
        <div className="secure-note"><ShieldCheck size={15}/> Acesso protegido pelo Supabase Auth e políticas de segurança.</div>
      </section>
    </main>
  );

  return (
    <main className="auth-shell">
      <section className="workspace-card">
        <header className="workspace-header">
          <div className="brand-mark"><Wallet size={25}/></div>
          <div className="workspace-user"><strong>{session.user.user_metadata?.full_name || session.user.email}</strong><span>{session.user.email}</span></div>
          <button className="icon-button" title="Sair" onClick={()=>client.auth.signOut()}><LogOut size={18}/></button>
        </header>
        {!family ? (
          <>
            <span className="eyebrow">PRIMEIRO ACESSO</span>
            <h1>Vamos configurar sua família.</h1>
            <p className="muted">Crie o espaço compartilhado. Você será o administrador inicial e poderá convidar Lucileni.</p>
            <form onSubmit={createFamily} className="form-stack">
              <label>Nome da família<input value={familyName} onChange={e=>setFamilyName(e.target.value)} required maxLength={80}/></label>
              <button className="primary-button" disabled={busy}>Criar espaço familiar<ArrowRight size={17}/></button>
            </form>
            <div className="invite-divider"><span>OU</span></div>
            <h3>Já recebeu um convite?</h3>
            <form onSubmit={acceptInvite} className="form-stack">
              <label>Código do convite<input value={acceptToken} onChange={e=>setAcceptToken(e.target.value)} required placeholder="Cole o código recebido"/></label>
              <button className="secondary-button" disabled={busy}>Aceitar convite</button>
            </form>
          </>
        ) : (
          <>
            <span className="eyebrow">ESPAÇO FAMILIAR</span>
            <h1>{family.name}</h1>
            <p className="muted">Seu espaço privado está criado. O próximo passo é conectar a outra pessoa da família.</p>
            <div className="member-panel">
              <div className="member-icon"><HeartHandshake size={22}/></div>
              <div><strong>{session.user.user_metadata?.full_name || session.user.email}</strong><span>{role === "owner" ? "Administrador" : "Membro"} · Acesso ativo</span></div>
              <CheckCircle2 className="member-check" size={20}/>
            </div>
            {role === "owner" && <section className="invite-panel">
              <h3>Convidar Lucileni</h3>
              <p className="muted">Informe o e-mail que ela usará no cadastro. O sistema gera um convite válido por 14 dias.</p>
              <form onSubmit={createInvite} className="form-stack">
                <label>E-mail da pessoa convidada<input type="email" value={inviteEmail} onChange={e=>setInviteEmail(e.target.value)} required placeholder="email da Lucileni"/></label>
                <button className="primary-button" disabled={busy}>Gerar convite<ArrowRight size={17}/></button>
              </form>
              {inviteToken && <div className="token-box"><span>Código para compartilhar</span><code>{inviteToken}</code><button className="secondary-button" onClick={()=>navigator.clipboard.writeText(inviteToken)}><Copy size={15}/> Copiar código</button></div>}
            </section>}
            {role === "member" && <p className="notice success">Você já está conectado ao espaço familiar.</p>}
            <div className="next-step"><ShieldCheck size={18}/><span>Os dados financeiros só serão acessíveis aos membros desta família.</span></div>
          </>
        )}
        {message && <p className="notice success">{message}</p>}
        {error && <p className="notice error">{error}</p>}
      </section>
    </main>
  );
}
