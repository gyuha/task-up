import { useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { api, type User } from './api';

export function Login() {
  const client = useQueryClient();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const registering = mode === 'register';

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    try {
      const user = await api<User>('POST', `auth/${mode}`, Object.fromEntries(new FormData(e.currentTarget)));
      client.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' });
      client.setQueryData(['me'], user);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };
  return (
    <main className="login">
      <form className="login-card" onSubmit={submit}>
        <span className="logo large">✓</span>
        <h1>{registering ? 'Create your account' : 'Welcome back!'}</h1>
        {registering && <label>Full name<input className="input" name="name" required maxLength={60} autoComplete="name" /></label>}
        <label>Email<input className="input" name="email" type="email" required autoComplete="email" /></label>
        <label>
          Password
          <input className="input" name="password" type="password" required minLength={registering ? 8 : undefined} autoComplete={registering ? 'new-password' : 'current-password'} />
        </label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="btn primary big" disabled={busy}>{registering ? 'Sign up' : 'Log in'}</button>
        <button type="button" className="link" onClick={() => { setMode(registering ? 'login' : 'register'); setError(''); }}>
          {registering ? 'Already have an account? Log in' : "Don't have an account? Sign up"}
        </button>
      </form>
    </main>
  );
}
