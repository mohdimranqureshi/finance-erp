import type { ReactNode } from 'react';
import { Avatar, Button, Col, Flex, Input, Row, Space, Typography, theme } from 'antd';
import {
  AuditOutlined, BankOutlined, LockOutlined, MailOutlined, RobotOutlined, SafetyCertificateOutlined, UserOutlined,
} from '@ant-design/icons';
import { LoginForm, ProFormText } from '@ant-design/pro-components';
import { useToastFeed } from '../toast';

const POINTS = [
  { icon: <SafetyCertificateOutlined />, title: 'Maker-checker approval', text: 'Every journal is reviewed by a second person, with an append-only audit trail.' },
  { icon: <AuditOutlined />, title: 'India-first compliance', text: 'GST and TDS sub-ledgers, invoices, bills and statutory reports built in.' },
  { icon: <RobotOutlined />, title: 'AI proposes, people approve', text: 'Nothing reaches the ledger unreviewed.' },
];

function AuthLayout({ children }: { children: ReactNode }) {
  const { token } = theme.useToken();
  return <Row style={{ minHeight: '100vh' }}>
    <Col xs={0} lg={12}>
      <Flex vertical justify="space-between" gap={32} style={{
        height: '100%', padding: 64, color: token.colorTextLightSolid,
        background: `linear-gradient(135deg, ${token.colorPrimary}, ${token.colorPrimaryActive})`,
      }}>
        <Space size={12}>
          <Avatar size={44} shape="square" icon={<BankOutlined />} style={{ background: 'rgba(255,255,255,0.2)' }} />
          <Typography.Title level={3} style={{ margin: 0, color: 'inherit' }}>FinoraAI</Typography.Title>
        </Space>

        <Space direction="vertical" size={40}>
          <Space direction="vertical" size={12}>
            <Typography.Title style={{ margin: 0, color: 'inherit' }}>Accounting you can inspect, verify and trust.</Typography.Title>
            <Typography.Text style={{ color: 'inherit', opacity: 0.85, fontSize: 16 }}>
              A finance ERP for Indian businesses and the accountants who work for them.
            </Typography.Text>
          </Space>
          <Space direction="vertical" size={24}>
            {POINTS.map(p => <Flex key={p.title} gap={16} align="flex-start">
              <Avatar size={40} icon={p.icon} style={{ background: 'rgba(255,255,255,0.2)', flex: 'none' }} />
              <div>
                <Typography.Text strong style={{ color: 'inherit', fontSize: 16 }}>{p.title}</Typography.Text>
                <br />
                <Typography.Text style={{ color: 'inherit', opacity: 0.85 }}>{p.text}</Typography.Text>
              </div>
            </Flex>)}
          </Space>
        </Space>

        <Typography.Text style={{ color: 'inherit', opacity: 0.7 }}>
          Use synthetic data until your accounting and security review is complete.
        </Typography.Text>
      </Flex>
    </Col>
    <Col xs={24} lg={12}>
      <Flex vertical justify="center" align="center" style={{ minHeight: '100vh', padding: 24, background: token.colorBgContainer }}>
        {children}
      </Flex>
    </Col>
  </Row>;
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
  useToastFeed(error, message);
  const logo = <BankOutlined style={{ fontSize: 32 }} />;
  const submit = (text: string) => ({ searchConfig: { submitText: text }, submitButtonProps: { loading: busy, block: true, size: 'large' as const } });

  if (mfaStep && !inviting) return <AuthLayout>
    <LoginForm logo={logo} title="Two-factor authentication" subTitle="Verify it's you"
      submitter={submit('Verify and sign in')} onFinish={async () => { await onSubmit(); }}
      actions={<Space direction="vertical" style={{ width: '100%' }}>
        <Button block disabled={busy} onClick={() => setUseRecovery(!useRecovery)}>
          {useRecovery ? 'Use authenticator code instead' : 'Use a recovery code instead'}
        </Button>
        <Button block disabled={busy} onClick={onCancelMfa}>Back to sign in</Button>
        <Typography.Text type="secondary">Lost your device and recovery codes? Ask your administrator to reset two-factor authentication.</Typography.Text>
      </Space>}>
      <Typography.Paragraph type="secondary">{useRecovery
        ? `Enter one of the recovery codes saved for ${email}. Each code works only once.`
        : `Enter the 6-digit code from the authenticator app linked to ${email}.`}</Typography.Paragraph>
      {useRecovery
        ? <ProFormText name="code" label="Recovery code" placeholder="XXXX-XXXX-XXXX-XXXX"
          fieldProps={{ size: 'large', value: mfaCode, onChange: e => setMfaCode(e.target.value), autoComplete: 'off', maxLength: 32, autoFocus: true }}
          rules={[{ required: true, message: 'Enter one of your recovery codes.' }]} />
        : <div style={{ marginBlockEnd: 24 }}>
          <Typography.Text>Authentication code</Typography.Text>
          <Input.OTP length={6} size="large" value={mfaCode} onChange={setMfaCode} autoFocus style={{ display: 'flex', marginBlockStart: 8 }} />
        </div>}
    </LoginForm>
  </AuthLayout>;

  return <AuthLayout>
    <LoginForm logo={logo} title={inviting ? 'Accept invitation' : 'Welcome back'}
      subTitle={inviting ? 'Create your account to join the company that invited you.' : 'Sign in to your FinoraAI workspace'}
      submitter={submit(inviting ? 'Accept invitation' : 'Sign in')} onFinish={async () => { await onSubmit(); }}
      actions={<Typography.Text type="secondary">{inviting
        ? 'Use at least 12 characters and a unique password.'
        : 'No account yet? Your administrator creates it and adds you to a company.'}</Typography.Text>}>
      {inviting
        ? <ProFormText name="displayName" label="Display name" placeholder="Your full name"
          fieldProps={{ size: 'large', prefix: <UserOutlined />, value: displayName, onChange: e => setDisplayName(e.target.value) }}
          rules={[{ required: true, message: 'Enter your name.' }]} />
        : <ProFormText name="email" label="Email" placeholder="you@company.in"
          fieldProps={{ size: 'large', prefix: <MailOutlined />, type: 'email', autoComplete: 'username', value: email, onChange: e => setEmail(e.target.value) }}
          rules={[{ required: true, type: 'email', message: 'Enter a valid email address.' }]} />}
      <ProFormText.Password name="password" label="Password" placeholder="Enter your password"
        fieldProps={{ size: 'large', prefix: <LockOutlined />, autoComplete: inviting ? 'new-password' : 'current-password', value: password, onChange: e => setPassword(e.target.value) }}
        rules={[{ required: true, message: 'Enter your password.' }, ...(inviting ? [{ min: 12, message: 'Use at least 12 characters.' }] : [])]} />
    </LoginForm>
  </AuthLayout>;
}
