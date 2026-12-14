import type { ReactNode } from 'react';
import { Landmark, Lock, Mail, ShieldCheck, Sparkles, UserRound, FileCheck } from 'lucide-react';
import { Button, Form, FormItem, Input, OtpInput, PasswordInput, useForm, useToastFeed } from '../components/ui';

const POINTS = [
  { icon: <ShieldCheck className="size-5" />, title: 'Maker-checker approval', text: 'Every journal is reviewed by a second person, with an append-only audit trail.' },
  { icon: <FileCheck className="size-5" />, title: 'India-first compliance', text: 'GST and TDS sub-ledgers, invoices, bills and statutory reports built in.' },
  { icon: <Sparkles className="size-5" />, title: 'AI proposes, people approve', text: 'Nothing reaches the ledger unreviewed.' },
];

function AuthLayout({ children }: { children: ReactNode }) {
  return <div className="grid min-h-screen bg-white dark:bg-gray-900 lg:grid-cols-2">
    <div className="flex items-center justify-center p-6 sm:p-12">
      <div className="w-full max-w-md">{children}</div>
    </div>
    <div className="relative hidden flex-col justify-center gap-10 overflow-hidden bg-brand-950 p-16 text-white lg:flex">
      <div aria-hidden className="absolute inset-0 opacity-10 [background-image:linear-gradient(#fff_1px,transparent_1px),linear-gradient(90deg,#fff_1px,transparent_1px)] [background-size:48px_48px]" />
      <div className="relative flex items-center gap-3 text-2xl font-semibold">
        <span className="flex size-10 items-center justify-center rounded-lg bg-white text-brand-950"><Landmark className="size-6" /></span>FinoraAI
      </div>
      <div className="relative">
        <h2 className="text-title-sm font-semibold">Accounting you can inspect, verify and trust.</h2>
        <p className="mt-3 text-white/70">A finance ERP for Indian businesses and the accountants who work for them.</p>
      </div>
      <div className="relative space-y-5">
        {POINTS.map(p => <div key={p.title} className="flex items-start gap-4">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-white/15">{p.icon}</span>
          <div><strong className="block">{p.title}</strong><span className="text-white/70">{p.text}</span></div>
        </div>)}
      </div>
      <p className="relative text-theme-sm text-white/60">Use synthetic data until your accounting and security review is complete.</p>
    </div>
  </div>;
}

function Heading({ title, subtitle }: { title: string; subtitle: string }) {
  return <div className="mb-8">
    <span className="mb-4 flex size-10 items-center justify-center rounded-lg bg-brand-500 text-white"><Landmark className="size-6" /></span>
    <h1 className="text-title-sm font-semibold text-gray-800 dark:text-white/90">{title}</h1>
    <p className="mt-2 text-theme-sm text-gray-500 dark:text-gray-400">{subtitle}</p>
  </div>;
}

export default function SignInView({
  inviteToken, email, setEmail, password, setPassword, displayName, setDisplayName,
  mfaStep, mfaCode, setMfaCode, useRecovery, setUseRecovery, onCancelMfa,
  busy, error, message, onSubmit,
}: {
  inviteToken: string;
  email: string; setEmail: (v: string) => void;
  password: string; setPassword: (v: string) => void;
  displayName: string; setDisplayName: (v: string) => void;
  mfaStep: boolean; mfaCode: string; setMfaCode: (v: string) => void;
  useRecovery: boolean; setUseRecovery: (v: boolean) => void; onCancelMfa: () => void;
  busy: boolean; error: string; message: string; onSubmit: () => Promise<unknown>;
}) {
  const inviting = Boolean(inviteToken);
  const form = useForm();
  useToastFeed(error, message);
  const submit = () => { void onSubmit(); };
  const submitButton = (text: string) => <Button type="submit" variant="primary" block loading={busy}>{text}</Button>;

  if (mfaStep && !inviting) return <AuthLayout>
    <Heading title="Two-factor authentication" subtitle="Verify it's you" />
    <p className="mb-5 text-theme-sm text-gray-500 dark:text-gray-400">{useRecovery
      ? `Enter one of the recovery codes saved for ${email}. Each code works only once.`
      : `Enter the 6-digit code from the authenticator app linked to ${email}.`}</p>
    <Form form={form} onFinish={submit}>
      {useRecovery
        ? <FormItem label="Recovery code" required>
          <Input value={mfaCode} onChange={setMfaCode} placeholder="XXXX-XXXX-XXXX-XXXX" autoComplete="off" maxLength={32} autoFocus />
        </FormItem>
        : <FormItem label="Authentication code"><OtpInput value={mfaCode} onChange={setMfaCode} autoFocus /></FormItem>}
      {submitButton('Verify and sign in')}
    </Form>
    <div className="mt-4 space-y-3">
      <Button block disabled={busy} onClick={() => setUseRecovery(!useRecovery)}>{useRecovery ? 'Use authenticator code instead' : 'Use a recovery code instead'}</Button>
      <Button block disabled={busy} onClick={onCancelMfa}>Back to sign in</Button>
      <p className="text-theme-sm text-gray-500 dark:text-gray-400">Lost your device and recovery codes? Ask your administrator to reset two-factor authentication.</p>
    </div>
  </AuthLayout>;

  return <AuthLayout>
    <Heading title={inviting ? 'Accept invitation' : 'Welcome back'}
      subtitle={inviting ? 'Create your account to join the company that invited you.' : 'Sign in to your FinoraAI workspace'} />
    <form noValidate onSubmit={e => { e.preventDefault(); submit(); }} className="space-y-5">
      {inviting
        ? <div>
          <label htmlFor="displayName" className="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-400">Display name<span className="ml-0.5 text-error-500">*</span></label>
          <Input id="displayName" value={displayName} onChange={setDisplayName} placeholder="Your full name" prefix={<UserRound />} required />
        </div>
        : <div>
          <label htmlFor="email" className="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-400">Email<span className="ml-0.5 text-error-500">*</span></label>
          <Input id="email" type="email" value={email} onChange={setEmail} placeholder="you@company.in" autoComplete="username" prefix={<Mail />} required />
        </div>}
      <div>
        <label htmlFor="password" className="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-400">Password<span className="ml-0.5 text-error-500">*</span></label>
        <div className="relative">
          <span className="pointer-events-none absolute left-0 top-0 z-1 flex h-11 w-11 items-center justify-center text-gray-400"><Lock className="size-4" /></span>
          <PasswordInput id="password" value={password} onChange={setPassword} placeholder="Enter your password"
            autoComplete={inviting ? 'new-password' : 'current-password'} className="[&_input]:pl-11" required />
        </div>
      </div>
      {submitButton(inviting ? 'Accept invitation' : 'Sign in')}
    </form>
    <p className="mt-5 text-theme-sm text-gray-500 dark:text-gray-400">{inviting
      ? 'Use at least 12 characters and a unique password.'
      : 'No account yet? Your administrator creates it and adds you to a company.'}</p>
  </AuthLayout>;
}
