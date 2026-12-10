import { Button, Drawer, Empty, FloatButton } from 'antd';
import { ExpandOutlined, RobotOutlined } from '@ant-design/icons';
import AiWorkspace from '../AiWorkspace';

export default function AiDock({ open, onOpenChange, onOpenFullPage, hidden, companyId, onChanged }: {
  open: boolean; onOpenChange: (open: boolean) => void; onOpenFullPage: () => void;
  hidden: boolean; companyId: number | ''; onChanged: () => Promise<void>;
}) {
  return <>
    <Drawer open={open && !hidden} onClose={() => onOpenChange(false)} width={440} mask={false}
      title={<><RobotOutlined /> AI assistant</>}
      extra={<Button size="small" icon={<ExpandOutlined />} onClick={onOpenFullPage}>Full page</Button>}>
      {companyId !== ''
        ? <AiWorkspace compact companyId={Number(companyId)} onChanged={onChanged} onOpenFull={onOpenFullPage} />
        : <Empty description="Select or create a company to use the AI assistant." />}
    </Drawer>

    {!hidden && !open && <FloatButton type="primary" icon={<RobotOutlined />} tooltip="AI assistant"
      aria-label="Open AI assistant" onClick={() => onOpenChange(true)} />}
  </>;
}
