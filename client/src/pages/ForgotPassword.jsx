import { useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import AuthLayout from '../components/AuthLayout.jsx';
import { Field } from './Login.jsx';

export default function ForgotPassword() {
  const [params] = useSearchParams();
  const token = params.get('token');
  return token ? <ResetForm token={token} /> : <RequestForm />;
}

function RequestForm() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  async function onSubmit(e) {
    e.preventDefault();
    await api.forgotPassword(email);
    setSent(true);
  }
  return (
    <AuthLayout title="Reset your password" subtitle="We'll send a single-use reset link">
      {sent ? (
        <p className="text-sm text-slate-300">
          If an account exists for that address, a reset link has been sent (check the server console in dev mode).
        </p>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4">
          <Field label="Email" type="email" value={email} onChange={setEmail} autoFocus />
          <button className="w-full rounded-lg bg-indigo-500 py-2.5 font-medium hover:bg-indigo-400">Send reset link</button>
        </form>
      )}
      <p className="mt-4 text-center text-sm text-slate-400">
        <Link to="/login" className="hover:text-white">Back to log in</Link>
      </p>
    </AuthLayout>
  );
}

function ResetForm({ token }) {
  const [password, setPassword] = useState('');
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  async function onSubmit(e) {
    e.preventDefault();
    setError('');
    try {
      await api.resetPassword(token, password);
      setDone(true);
    } catch (err) {
      setError(err.message);
    }
  }
  return (
    <AuthLayout title="Choose a new password" subtitle="Your reset link is single-use">
      {done ? (
        <p className="text-sm text-emerald-400">Password updated. <Link to="/login" className="underline">Log in</Link></p>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4">
          <Field label="New password" type="password" value={password} onChange={setPassword} autoFocus />
          {error && <p className="text-sm text-rose-400">{error}</p>}
          <button className="w-full rounded-lg bg-indigo-500 py-2.5 font-medium hover:bg-indigo-400">Update password</button>
        </form>
      )}
    </AuthLayout>
  );
}
