import { checkDeck, type DeckRules } from '@playmat/table-core';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DeckRulesStatus } from './DeckRulesStatus';

function show(entries: [string, number, string[]?][], rules: DeckRules) {
  const check = checkDeck(
    entries.map(([name, count, tags = []]) => ({ name, count, tags })),
    rules,
  );
  return render(<DeckRulesStatus check={check} />);
}

describe('組牌規則提醒', () => {
  it('沒有規則時說明不檢查', () => {
    show([['火焰', 3]], {});
    expect(screen.getByText('這份設定檔沒有組牌規則，不檢查張數。')).toBeInTheDocument();
  });

  it('總張數符合', () => {
    show([['火焰', 10]], { size: 10 });
    expect(screen.getByText('總張數 10／10')).toBeInTheDocument();
  });

  it('總張數不夠時說還差幾張', () => {
    show([['火焰', 7]], { size: 10 });
    expect(screen.getByText('總張數 7／10，還差 3 張')).toBeInTheDocument();
  });

  it('總張數太多時說多了幾張', () => {
    show([['火焰', 12]], { size: 10 });
    expect(screen.getByText('總張數 12／10，多了 2 張')).toBeInTheDocument();
  });

  it('同名都在上限內', () => {
    show(
      [
        ['火焰', 4],
        ['流水', 2],
      ],
      { copyLimit: 4 },
    );
    expect(screen.getByText('同名卡片都在 4 張以內')).toBeInTheDocument();
  });

  it('同名超過上限時列出卡名與張數，卡圖不同的同名卡片合併計算', () => {
    show(
      [
        ['火焰', 3],
        ['火焰', 2],
        ['Fire', 6],
      ],
      { copyLimit: 4 },
    );
    expect(screen.getByText('同名上限 4 張，超過的有：')).toBeInTheDocument();
    const items = screen.getAllByRole('listitem').map((li) => li.textContent);
    expect(items).toContain('Fire 6 張');
    expect(items).toContain('火焰 5 張');
  });

  it('豁免標籤說明哪些標籤不受限，列出目前不受限的卡片', () => {
    show(
      [
        ['基本火', 12, ['基本']],
        ['火焰', 4],
      ],
      {
        copyLimit: 4,
        exemptTags: ['基本', '能量'],
      },
    );
    expect(screen.getByText('同名卡片都在 4 張以內')).toBeInTheDocument();
    expect(screen.getByText(/有「基本」、「能量」標籤的卡片不受同名上限限制/)).toBeInTheDocument();
    expect(screen.getByText('目前不受限的卡片：基本火 12 張')).toBeInTheDocument();
  });
});
