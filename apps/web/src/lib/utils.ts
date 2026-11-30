import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

/** 合併 class：後面的 Tailwind class 會蓋掉前面衝突的那個。shadcn 元件都用這個。 */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
