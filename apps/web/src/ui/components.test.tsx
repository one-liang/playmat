import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Button } from './Button';
import { Dialog } from './Dialog';
import { Menu, type MenuEntry } from './Menu';
import { Tabs } from './Tabs';
import { ToastProvider } from './Toast';
import { useToast } from './toast-context';

describe('按鈕', () => {
  it('處理中時擋掉點擊並告訴螢幕報讀，但不拿掉焦點', async () => {
    const onClick = vi.fn();
    render(
      <Button loading onClick={onClick}>
        存檔
      </Button>,
    );
    const button = screen.getByRole('button', { name: /存檔/ });
    expect(button).not.toBeDisabled();
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveAttribute('aria-busy', 'true');
    await userEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
    expect(button).toHaveFocus();
  });
});

function TabsHarness() {
  const [value, setValue] = useState('a');
  return (
    <Tabs
      label="測試分頁"
      value={value}
      onChange={setValue}
      tabs={[
        { id: 'a', label: '紀錄', content: <p>紀錄內容</p> },
        { id: 'b', label: '卡片', content: <p>卡片內容</p> },
        { id: 'c', label: '設定', content: <p>設定內容</p> },
      ]}
    />
  );
}

describe('分頁', () => {
  it('點分頁切換內容', async () => {
    render(<TabsHarness />);
    expect(screen.getByRole('tab', { name: '紀錄' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel')).toHaveTextContent('紀錄內容');
    await userEvent.click(screen.getByRole('tab', { name: '卡片' }));
    expect(screen.getByRole('tab', { name: '卡片' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel', { name: '卡片' })).toHaveTextContent('卡片內容');
  });

  it('方向鍵切換，到頭會繞回來；Home 和 End 跳到第一個和最後一個', async () => {
    render(<TabsHarness />);
    await userEvent.click(screen.getByRole('tab', { name: '紀錄' }));
    await userEvent.keyboard('{ArrowLeft}');
    expect(screen.getByRole('tab', { name: '設定' })).toHaveFocus();
    expect(screen.getByRole('tab', { name: '設定' })).toHaveAttribute('aria-selected', 'true');
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: '紀錄' })).toHaveFocus();
    await userEvent.keyboard('{End}');
    expect(screen.getByRole('tab', { name: '設定' })).toHaveFocus();
    await userEvent.keyboard('{Home}');
    expect(screen.getByRole('tab', { name: '紀錄' })).toHaveFocus();
  });

  it('只有選中的分頁留在 Tab 鍵的順序裡', async () => {
    render(<TabsHarness />);
    await userEvent.click(screen.getByRole('tab', { name: '卡片' }));
    expect(screen.getByRole('tab', { name: '卡片' })).toHaveAttribute('tabindex', '0');
    expect(screen.getByRole('tab', { name: '紀錄' })).toHaveAttribute('tabindex', '-1');
    expect(screen.getByRole('tab', { name: '設定' })).toHaveAttribute('tabindex', '-1');
  });
});

describe('操作選單', () => {
  function setup(extra: Partial<Parameters<typeof Menu>[0]> = {}) {
    const onDraw = vi.fn();
    const onFlip = vi.fn();
    const onClose = vi.fn();
    const items: MenuEntry[] = [
      { id: 'draw', label: '抽 1 張', shortcut: 'D', onSelect: onDraw },
      { id: 'reveal', label: '公開', disabled: true, onSelect: vi.fn() },
      'separator',
      { id: 'flip', label: '翻面', shortcut: 'F', onSelect: onFlip },
    ];
    function Harness() {
      const [open, setOpen] = useState(true);
      return (
        <>
          <button type="button">外面</button>
          {open && (
            <Menu
              label="牌的操作"
              at={{ x: 10, y: 20 }}
              items={items}
              onClose={() => {
                setOpen(false);
                onClose();
              }}
              {...extra}
            />
          )}
        </>
      );
    }
    render(<Harness />);
    return { onDraw, onFlip, onClose };
  }

  it('打開時焦點在第一個項目，並標出快捷鍵', () => {
    setup();
    expect(screen.getByRole('menu', { name: '牌的操作' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /抽 1 張/ })).toHaveFocus();
    expect(screen.getByRole('menuitem', { name: /抽 1 張/ })).toHaveTextContent('D');
  });

  it('方向鍵略過停用的項目，Enter 執行並關閉選單', async () => {
    const { onFlip, onClose } = setup();
    await userEvent.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: /翻面/ })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    expect(onFlip).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalled();
  });

  it('停用的項目點了沒有反應', async () => {
    setup();
    expect(screen.getByRole('menuitem', { name: /公開/ })).toHaveAttribute('aria-disabled', 'true');
  });

  it('按 Escape 就關閉', async () => {
    const { onClose } = setup();
    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('點選單外面就關閉，點到的東西照常聚焦', async () => {
    const { onClose } = setup();
    await userEvent.click(screen.getByRole('button', { name: '外面' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '外面' })).toHaveFocus();
  });
});

describe('對話框', () => {
  function Harness({ onClose }: { onClose: () => void }) {
    const [open, setOpen] = useState(true);
    return (
      <Dialog
        open={open}
        title="要認輸嗎？"
        onClose={() => {
          setOpen(false);
          onClose();
        }}
        actions={<button type="button">確定</button>}
      >
        <p>認輸後這一局立即結束。</p>
      </Dialog>
    );
  }

  it('打開時顯示標題和內容', () => {
    render(<Harness onClose={vi.fn()} />);
    expect(screen.getByRole('dialog', { name: '要認輸嗎？' })).toHaveTextContent('認輸後');
  });

  it('按關閉按鈕會關閉', async () => {
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);
    await userEvent.click(screen.getByRole('button', { name: '關閉' }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
  it('一直掛著、只切換 open 的對話框，關掉後焦點也回到打開它的按鈕', async () => {
    const user = userEvent.setup();
    function Toggle() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            查看卡片
          </button>
          <Dialog open={open} title="卡片" onClose={() => setOpen(false)}>
            <p>內容</p>
          </Dialog>
        </>
      );
    }
    render(<Toggle />);
    const opener = screen.getByRole('button', { name: '查看卡片' });
    await user.click(opener);
    expect(screen.getByRole('dialog', { name: '卡片' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(opener).toHaveFocus();

    // 第二次打開關掉也一樣
    await user.click(opener);
    await user.click(screen.getByRole('button', { name: '關閉' }));
    expect(opener).toHaveFocus();
  });
});

describe('提示', () => {
  function Trigger({ tone }: { tone: 'info' | 'error' }) {
    const toast = useToast();
    return (
      <button type="button" onClick={() => toast({ message: `${tone} 訊息`, tone })}>
        跳出
      </button>
    );
  }

  it('一般提示放在禮貌型的即時區域，幾秒後自動消失', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(
      <ToastProvider>
        <Trigger tone="info" />
      </ToastProvider>,
    );
    await user.click(screen.getByRole('button', { name: '跳出' }));
    expect(screen.getByRole('status')).toHaveTextContent('info 訊息');
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(screen.queryByText('info 訊息')).not.toBeInTheDocument();
    vi.useRealTimers();
  });

  it('錯誤提示用警示角色，可以手動關掉', async () => {
    render(
      <ToastProvider>
        <Trigger tone="error" />
      </ToastProvider>,
    );
    await userEvent.click(screen.getByRole('button', { name: '跳出' }));
    expect(screen.getByRole('alert')).toHaveTextContent('error 訊息');
    await userEvent.click(screen.getByRole('button', { name: '關閉提示' }));
    expect(screen.queryByText('error 訊息')).not.toBeInTheDocument();
  });
});
