import { expect, type Page } from '@playwright/test';
import { cardPng, type Rgb } from './card-images';

export interface Card {
  name: string;
  color: Rgb;
}

export const palette = (prefix: string, colors: readonly Rgb[]): Card[] =>
  colors.map((color, i) => ({ name: `${prefix} ${i + 1}`, color }));

/** 匯入卡圖，再組一副新牌組，每張卡片放 copies 張。 */
export async function buildDeck(page: Page, cards: readonly Card[], copies: number) {
  await page.goto('/#/collection');
  await page.getByTestId('import-files').setInputFiles(
    cards.map((c) => ({
      name: `${c.name}.png`,
      mimeType: 'image/png',
      buffer: cardPng(c.color),
    })),
  );
  await expect(page.getByText(`匯入了 ${cards.length} 張卡片`, { exact: true })).toBeVisible();

  await page.goto('/#/decks');
  await page.getByRole('button', { name: '新增牌組' }).first().click();
  await expect(page).toHaveURL(/#\/decks\/[\w-]+$/);
  for (const card of cards) {
    const add = page.getByRole('button', { name: `加一張「${card.name}」` }).first();
    for (let n = 1; n <= copies; n++) {
      await add.click();
      await expect(page.getByLabel(`${card.name}：${n} 張`, { exact: true })).toBeVisible();
    }
  }
}
