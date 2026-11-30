import type { ReactNode } from 'react';
import { Tabs as TabsRoot, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

export interface TabItem {
  id: string;
  label: string;
  content: ReactNode;
  /** 分頁標題旁的數字，例如張數。 */
  count?: number;
}

export interface TabsProps {
  /** 整組分頁的名稱，給螢幕報讀。 */
  label: string;
  tabs: TabItem[];
  value: string;
  onChange: (id: string) => void;
}

/** 分頁，底層是 shadcn 的 Tabs（Radix）：方向鍵切換並直接選取，到頭會繞回來；Home、End 跳到頭尾。 */
export function Tabs({ label, tabs, value, onChange }: TabsProps) {
  const current = tabs.some((t) => t.id === value) ? value : tabs[0]?.id;
  return (
    <TabsRoot value={current} onValueChange={onChange}>
      <TabsList aria-label={label}>
        {tabs.map((tab) => (
          <TabsTrigger key={tab.id} value={tab.id}>
            {tab.label}
            {tab.count !== undefined && (
              <span className="min-w-5 rounded-full bg-raised px-[5px] text-center text-xs leading-5 text-muted-foreground">
                {tab.count}
              </span>
            )}
          </TabsTrigger>
        ))}
      </TabsList>
      {tabs.map((tab) => (
        <TabsContent key={tab.id} value={tab.id}>
          {tab.content}
        </TabsContent>
      ))}
    </TabsRoot>
  );
}
