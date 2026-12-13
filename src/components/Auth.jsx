import { useState } from 'react';
import { supabase } from '../lib/supabase.js';

const ICON = import.meta.env.BASE_URL + 'icon.svg';

export default function Auth() {
  const [mode, setMode] = useState('signin'); // signin | signup | reset
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setMsg(null);
    try {
      if (mode === 'signin') {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      } else if (mode === 'signup') {
        const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: window.location.origin + import.meta.env.BASE_URL } });
        if (error) throw error;
        if (!data.session) setMsg({ ok: true, text: 'Check your email and click the link to confirm your account, then sign in.' });
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin + import.meta.env.BASE_URL });
        if (error) throw error;
        setMsg({ ok: true, text: 'If that email has an account, a reset link is on its way.' });
      }
    } catch (err) {
      setMsg({ ok: false, text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const google = () => supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: window.location.origin + import.meta.env.BASE_URL } });

  return (
    <div className="auth">
      <div className="auth-card">
        <img src={ICON} alt="" className="auth-logo" />
        <h1>Wiscape</h1>
        <p className="muted">Your landscape of wisdom</p>
        <button className="btn wide google" onClick={google} type="button">
          <span className="g">G</span> Continue with Google
        </button>
        <div className="or"><span>or</span></div>
        <form onSubmit={submit}>
          <input type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
          {mode !== 'reset' && (
            <input type="password" placeholder="Password (min 6 characters)" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6}
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} />
          )}
          <button className="btn primary wide" disabled={busy}>
            {busy ? '…' : mode === 'signin' ? 'Sign in' : mode === 'signup' ? 'Create account' : 'Send reset link'}
          </button>
        </form>
        {msg && <div className={`auth-msg ${msg.ok ? 'ok' : 'bad'}`}>{msg.text}</div>}
        <div className="auth-links">
          {mode !== 'signin' && <button onClick={() => setMode('signin')}>Have an account? Sign in</button>}
          {mode !== 'signup' && <button onClick={() => setMode('signup')}>New here? Create account</button>}
          {mode !== 'reset' && <button onClick={() => setMode('reset')}>Forgot password?</button>}
        </div>
      </div>
    </div>
  );
}
