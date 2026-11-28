import { createContext, useContext } from 'react';

export type ToastTone = 'info' | 'success' | 'error';

export interface ToastOptions {
  message: string;
  tone?: ToastTone;
  /** 幾毫秒後自動消失；錯誤預設不會自動消失。 */
  duration?: number;
}

export const ToastContext = createContext<((options: ToastOptions) => void) | null>(null);

/** 跳出提示：toast({ message, tone })。要放在 ToastProvider 裡面。 */
export function useToast() {
  const toast = useContext(ToastContext);
  if (!toast) throw new Error('useToast 必須放在 ToastProvider 裡面');
  return toast;
}
