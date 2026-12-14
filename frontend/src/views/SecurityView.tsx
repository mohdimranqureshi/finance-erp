import { useState } from 'react';
import { Check, Copy, KeyRound, Ban, ShieldCheck } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { api } from '../api';
import { Alert, Badge, Button, Code, Form, FormItem, Input, Muted, Panel, PasswordInput, useForm } from '../components/ui';
import type { InputProps } from '../components/ui/fields';
import type { Shell } from '../types';

type Setup = { secret: string; otpauthUri: string };
type EnableForm = { code?: string };
type DisableForm = { password?: string; code?: string };

function CopyButton({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return <button type="button" aria-label={label} title={label}
    onClick={() => { void navigator.clipboard.writeText(text).then(() => { setDone(true); window.setTimeout(() => setDone(false), 1500); }); }}
    className="inline-flex size-6 items-center justify-center rounded-md text-gray-400 hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-white/5 dark:hover:text-gray-300">
    {done ? <Check className="size-4 text-success-500" /> : <Copy className="size-4" />}
  </button>;
}

function DigitsInput({ onChange, ...rest }: InputProps) {
  return <Input {...rest} onChange={v => onChange?.(v.replace(/\D/g, ''))} />;
}

/** Self-service TOTP: setup shows the secret as text and a QR code, confirm with a code, show recovery codes once. */
export default function SecurityView({ shell, mfaEnabled, onChanged }: {
  shell: Shell; mfaEnabled: boolean; onChanged: (enabled: boolean) => void;
}) {
  const enableForm = useForm<EnableForm>();
  const disableForm = useForm<DisableForm>();
  const [setup, setSetup] = useState<Setup | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);

  const begin = () => shell.run(async () => {
    setRecoveryCodes([]);
    setSetup(await api<Setup>('/api/v1/auth/mfa/setup', { method: 'POST' }));
    enableForm.resetFields();
  });

  const enable = (values: EnableForm) => shell.run(async () => {
    const code = values.code ?? '';
    if (!/^\d{6}$/.test(code)) throw Error('Enter the 6-digit code shown in your authenticator app.');
    const result = await api<{ recoveryCodes: string[] }>('/api/v1/auth/mfa/enable', {
      method: 'POST', body: JSON.stringify({ code }),
    });
    setRecoveryCodes(result.recoveryCodes);
    setSetup(null); enableForm.resetFields();
    onChanged(true);
    shell.notify('Two-factor authentication is on. Save your recovery codes now. Other sessions were signed out.');
  });

  const disable = (values: DisableForm) => shell.run(async () => {
    const password = values.password ?? '';
    const code = values.code ?? '';
    if (!password || !code.trim()) throw Error('Enter your password and a current code or recovery code.');
    await api('/api/v1/auth/mfa/disable', { method: 'POST', body: JSON.stringify({ password, code: code.trim() }) });
    disableForm.resetFields(); setRecoveryCodes([]);
    onChanged(false);
    shell.notify('Two-factor authentication is off. Other sessions were signed out.');
  });

  const groups = (secret: string) => secret.match(/.{1,4}/g)?.join(' ') ?? secret;

  return <>
    {recoveryCodes.length > 0 && <Panel
      title="Recovery codes"
      description="Each code signs you in once if you lose your authenticator. Store them somewhere safe and offline. They will not be shown again."
      aside={<Badge>{recoveryCodes.length} codes</Badge>}>
      <div className="space-y-4">
        <div className="flex flex-col items-start gap-1">
          {recoveryCodes.map(c => <span key={c} className="inline-flex items-center gap-2"><Code>{c}</Code><CopyButton text={c} label="Copy recovery code" /></span>)}
        </div>
        <Button onClick={() => setRecoveryCodes([])}>I have saved these codes</Button>
      </div>
    </Panel>}

    <Panel
      title="Two-factor authentication"
      description="Protect your account with a time-based one-time code (TOTP) from an authenticator app such as Microsoft Authenticator, Google Authenticator or 1Password."
      aside={<Badge color={mfaEnabled ? 'success' : 'warning'}>{mfaEnabled ? 'On' : 'Off'}</Badge>}>

      {!mfaEnabled && !setup && <Button variant="primary" icon={<ShieldCheck className="size-4" />} disabled={shell.busy} onClick={begin}>
        Set up two-factor authentication
      </Button>}

      {!mfaEnabled && setup && <div className="space-y-4">
        <Alert>
          <strong>1. Add this account to your authenticator app</strong>
          <p>Choose “enter a setup key” and type the key below (time-based, 6 digits, 30 seconds), or paste the
            otpauth link into an app that accepts it. Keep this key private.</p>
        </Alert>
        <div className="inline-block rounded-lg bg-white p-3">
          <QRCodeSVG value={setup.otpauthUri} size={176} />
        </div>
        <div><Muted>Setup key</Muted></div>
        <div className="flex items-center gap-2"><Code>{groups(setup.secret)}</Code><CopyButton text={setup.secret} label="Copy setup key" /></div>
        <div><Muted>otpauth link</Muted></div>
        <div className="flex items-start gap-2"><Code className="break-all">{setup.otpauthUri}</Code><CopyButton text={setup.otpauthUri} label="Copy otpauth link" /></div>
        <Form form={enableForm} layout="inline" onFinish={values => enable(values)}>
          <FormItem name="code" label="2. Enter the current code" className="w-full sm:w-64"
            rules={[{ required: true }, { pattern: /^[0-9]{6}$/, message: 'Enter the 6-digit code.' }]}>
            <DigitsInput placeholder="123456" autoComplete="one-time-code" maxLength={6} />
          </FormItem>
          <Button variant="primary" type="submit" icon={<KeyRound className="size-4" />} disabled={shell.busy}>Turn on</Button>
          <Button disabled={shell.busy} onClick={() => { setSetup(null); enableForm.resetFields(); }}>Cancel</Button>
        </Form>
        <div><Muted>The setup expires after 15 minutes. Two-factor authentication is not active until a code is confirmed.</Muted></div>
      </div>}

      {mfaEnabled && <div className="space-y-4">
        <div><Muted>Sign-in asks for a code from your authenticator app. HTTP Basic API access is refused for this account.
          To turn it off, confirm your password and a current code or an unused recovery code.</Muted></div>
        <Form form={disableForm} layout="inline" onFinish={values => disable(values)}>
          <FormItem name="password" label="Password" className="w-full sm:w-64" rules={[{ required: true }]}>
            <PasswordInput maxLength={72} autoComplete="current-password" />
          </FormItem>
          <FormItem name="code" label="Code or recovery code" className="w-full sm:w-64" rules={[{ required: true }]}>
            <Input maxLength={32} autoComplete="one-time-code" />
          </FormItem>
          <Button variant="danger" type="submit" icon={<Ban className="size-4" />} disabled={shell.busy}>Turn off</Button>
        </Form>
      </div>}
    </Panel>
  </>;
}
