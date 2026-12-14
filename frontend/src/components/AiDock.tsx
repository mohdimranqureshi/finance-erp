import { Bot, Maximize2 } from 'lucide-react';
import { Button, Drawer, Empty } from './ui';
import AiWorkspace from '../AiWorkspace';

export default function AiDock({ open, onOpenChange, onOpenFullPage, hidden, companyId, onChanged }: {
  open: boolean; onOpenChange: (open: boolean) => void; onOpenFullPage: () => void;
  hidden: boolean; companyId: number | ''; onChanged: () => Promise<void>;
}) {
  return <>
    <Drawer open={open && !hidden} onClose={() => onOpenChange(false)} width={440} mask={false}
      title={<><Bot className="size-5" /> AI assistant</>}
      extra={<Button size="sm" icon={<Maximize2 className="size-4" />} onClick={onOpenFullPage}>Full page</Button>}>
      {companyId !== ''
        ? <AiWorkspace compact companyId={Number(companyId)} onChanged={onChanged} onOpenFull={onOpenFullPage} />
        : <Empty description="Select or create a company to use the AI assistant." />}
    </Drawer>

    {!hidden && !open && <button type="button" title="AI assistant" aria-label="Open AI assistant" onClick={() => onOpenChange(true)}
      className="fixed bottom-6 right-6 z-9999 flex size-14 items-center justify-center rounded-full bg-brand-500 text-white shadow-theme-lg transition hover:bg-brand-600 focus-visible:shadow-focus-ring">
      <Bot className="size-6" />
    </button>}
  </>;
}
