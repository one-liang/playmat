import { render, screen } from '@testing-library/react';
import { App } from './App';

describe('App', () => {
  it('顯示產品代號', () => {
    render(<App />);
    expect(screen.getByRole('heading', { level: 1, name: 'playmat' })).toBeTruthy();
  });
});
