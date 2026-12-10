import { useEffect } from 'react';
import { App } from 'antd';

/** Mirrors a component's local error/message state into Ant Design toast messages. */
export function useToastFeed(error?: string, message?: string) {
  const { message: toast } = App.useApp();
  useEffect(() => { if (error) toast.error({ content: error, key: error, duration: 9 }); }, [error]);
  useEffect(() => { if (message) toast.success({ content: message, key: message, duration: 5 }); }, [message]);
}
