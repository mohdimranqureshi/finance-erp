import { useState } from 'react';
import { Button, Flex, QRCode, Space, Tag, Typography } from 'antd';
import { KeyOutlined, SafetyCertificateOutlined, StopOutlined } from '@ant-design/icons';
import { ProForm, ProFormText } from '@ant-design/pro-components';
import { api } from '../api';
import { Alert, Panel } from '../ui';
import type { Shell } from '../types';

type Setup = { secret: string; otpauthUri: string };
type EnableForm = { code?: string };
type DisableForm = { password?: string; code?: string };

/** Self-service TOTP: setup shows the secret as text and a QR code, confirm with a code, show recovery codes once. */
export default function SecurityView({ shell, mfaEnabled, onChanged }: {
  shell: Shell; mfaEnabled: boolean; onChanged: (enabled: boolean) => void;
}) {
  const [enableForm] = ProForm.useForm<EnableForm>();
  const [disableForm] = ProForm.useForm<DisableForm>();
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
      aside={<Tag>{recoveryCodes.length} codes</Tag>}>
      <Space direction="vertical" size="middle">
        <Flex vertical gap={4}>
          {recoveryCodes.map(c => <Typography.Text key={c} code copyable>{c}</Typography.Text>)}
        </Flex>
        <Button onClick={() => setRecoveryCodes([])}>I have saved these codes</Button>
      </Space>
    </Panel>}

    <Panel
      title="Two-factor authentication"
      description="Protect your account with a time-based one-time code (TOTP) from an authenticator app such as Microsoft Authenticator, Google Authenticator or 1Password."
      aside={<Tag color={mfaEnabled ? 'success' : 'warning'}>{mfaEnabled ? 'On' : 'Off'}</Tag>}>

      {!mfaEnabled && !setup && <Button type="primary" icon={<SafetyCertificateOutlined />} disabled={shell.busy} onClick={begin}>
        Set up two-factor authentication
      </Button>}

      {!mfaEnabled && setup && <Space direction="vertical" size="middle" style={{ width: '100%' }}>
        <Alert>
          <strong>1. Add this account to your authenticator app</strong>
          <p>Choose “enter a setup key” and type the key below (time-based, 6 digits, 30 seconds), or paste the
            otpauth link into an app that accepts it. Keep this key private.</p>
        </Alert>
        <QRCode value={setup.otpauthUri} />
        <Typography.Text type="secondary">Setup key</Typography.Text>
        <Typography.Text code copyable={{ text: setup.secret }}>{groups(setup.secret)}</Typography.Text>
        <Typography.Text type="secondary">otpauth link</Typography.Text>
        <Typography.Paragraph code copyable style={{ wordBreak: 'break-all', marginBlockEnd: 0 }}>{setup.otpauthUri}</Typography.Paragraph>
        <ProForm<EnableForm>
          form={enableForm}
          layout="inline"
          onFinish={async values => { await enable(values); }}
          submitter={{
            render: () => <Space>
              <Button type="primary" htmlType="submit" icon={<KeyOutlined />} disabled={shell.busy}>Turn on</Button>
              <Button disabled={shell.busy} onClick={() => { setSetup(null); enableForm.resetFields(); }}>Cancel</Button>
            </Space>,
          }}>
          <ProFormText name="code" label="2. Enter the current code" placeholder="123456"
            formItemProps={{ normalize: (value: string) => (value ?? '').replace(/\D/g, '') }}
            fieldProps={{ inputMode: 'numeric', autoComplete: 'one-time-code', maxLength: 6 }}
            rules={[{ required: true }, { pattern: /^[0-9]{6}$/, message: 'Enter the 6-digit code.' }]} />
        </ProForm>
        <Typography.Text type="secondary">The setup expires after 15 minutes. Two-factor authentication is not active until a code is confirmed.</Typography.Text>
      </Space>}

      {mfaEnabled && <Space direction="vertical" size="middle" style={{ width: '100%' }}>
        <Typography.Text type="secondary">Sign-in asks for a code from your authenticator app. HTTP Basic API access is refused for this account.
          To turn it off, confirm your password and a current code or an unused recovery code.</Typography.Text>
        <ProForm<DisableForm>
          form={disableForm}
          layout="inline"
          onFinish={async values => { await disable(values); }}
          submitter={{
            render: () => <Button danger type="primary" htmlType="submit" icon={<StopOutlined />} disabled={shell.busy}>Turn off</Button>,
          }}>
          <ProFormText.Password name="password" label="Password"
            fieldProps={{ maxLength: 72, autoComplete: 'current-password' }} rules={[{ required: true }]} />
          <ProFormText name="code" label="Code or recovery code"
            fieldProps={{ maxLength: 32, autoComplete: 'one-time-code', spellCheck: false }} rules={[{ required: true }]} />
        </ProForm>
      </Space>}
    </Panel>
  </>;
}
