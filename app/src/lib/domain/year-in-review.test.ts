import { describe, it, expect } from 'vitest';
import { computeYearInReview, type ReviewSale, type YearInReviewInput } from './year-in-review';
import { yearInReviewToMarkdown } from './year-in-review.markdown';

const employees = [
  { cardNumber: 'card-a', employeeNumber: '111' },
  { cardNumber: 'card-b', employeeNumber: '222' },
];

const chips = { barcode: '1', name: 'Chips', price: 2, quantity: 1, productId: 'p-chips' };
const coffee = { barcode: '_cafe_', name: 'Café', price: 1, quantity: 1 };

function sale(cardNumber: string, timestamp: string, items: ReviewSale['items']): ReviewSale {
  const totalAmount = items.reduce((sum, i) => sum + i.price * i.quantity, 0);
  return { cardNumber, timestamp, items, totalAmount };
}

function review(transactions: ReviewSale[], extra: Partial<YearInReviewInput> = {}) {
  return computeYearInReview({
    year: 2026,
    transactions,
    restockEvents: [],
    events: [],
    employees,
    generatedAt: new Date('2026-12-10T15:00:00Z'),
    ...extra,
  });
}

describe('computeYearInReview', () => {
  it('bounds the year in Toronto time, not UTC', () => {
    const result = review([
      // 23:30 Dec 31 2025 in Toronto — last year.
      sale('card-a', '2026-01-01T04:30:00Z', [chips]),
      // 00:30 Jan 1 2026 in Toronto — this year.
      sale('card-a', '2026-01-01T05:30:00Z', [chips]),
      // 22:00 Dec 31 2026 in Toronto — still this year.
      sale('card-a', '2027-01-01T03:00:00Z', [chips]),
      // 00:30 Jan 1 2027 in Toronto — next year.
      sale('card-a', '2027-01-01T05:30:00Z', [chips]),
    ]);

    expect(result.totals.sales).toBe(2);
    expect(result.dataSince).toBe('2026-01-01');
    expect(result.dataUntil).toBe('2026-12-31');
    expect(result.fun.firstSale?.local).toBe('2026-01-01 00:30');
  });

  it('counts cash and unregistered cards in totals but never names them', () => {
    const result = review([
      sale('_cash_', '2026-06-01T16:00:00Z', [{ ...coffee, quantity: 10 }]),
      sale('deleted-card', '2026-06-01T16:00:00Z', [{ ...chips, quantity: 9 }]),
      sale('card-b', '2026-06-01T17:00:00Z', [coffee, chips]),
    ]);

    expect(result.totals.coffees).toBe(11);
    expect(result.fun.cash).toEqual({ revenue: 10, sales: 1 });
    expect(result.champions.coffee).toEqual({ employeeNumbers: ['222'], value: 1, tied: false });
    expect(result.champions.overall?.employeeNumbers).toEqual(['222']);
    expect(result.champions.productFans).toEqual([
      { product: 'Chips', champion: { employeeNumbers: ['222'], value: 1, tied: false } },
    ]);
  });

  it('groups one product sold under several ids by name, fans included', () => {
    const result = review([
      sale('card-a', '2026-06-01T16:00:00Z', [{ ...chips, quantity: 3 }]),
      sale('card-a', '2026-06-02T16:00:00Z', [{ ...chips, productId: 'p-chips-2', barcode: '2', name: ' chips ', quantity: 2 }]),
      sale('card-b', '2026-06-03T16:00:00Z', [{ ...chips, quantity: 4 }]),
    ]);

    expect(result.products.topByUnits).toEqual([{ name: 'Chips', qty: 9, revenue: 18 }]);
    expect(result.products.distinctSold).toBe(1);
    expect(result.champions.productFans).toEqual([
      { product: 'Chips', champion: { employeeNumbers: ['111'], value: 5, tied: false } },
    ]);
  });

  it('lists every employee sharing the top value as ex aequo', () => {
    const result = review([
      sale('card-a', '2026-06-01T16:00:00Z', [{ ...chips, price: 0.1, quantity: 3 }]),
      sale('card-b', '2026-06-02T16:00:00Z', [{ ...chips, price: 0.3, quantity: 1 }]),
    ]);

    expect(result.champions.overall).toEqual({ employeeNumbers: ['111', '222'], value: 0.3, tied: true });
  });

  it('finds the longest run of consecutive sale days', () => {
    const result = review(
      ['2026-06-01', '2026-06-02', '2026-06-04', '2026-06-05', '2026-06-06'].map((d) =>
        sale('card-a', `${d}T16:00:00Z`, [chips])
      )
    );

    expect(result.fun.longestStreak).toEqual({ days: 3, from: '2026-06-04', to: '2026-06-06' });
    expect(result.time.activeDays).toBe(5);
  });

  it('returns empty stats for a year without sales', () => {
    const result = review([sale('card-a', '2025-06-01T16:00:00Z', [chips])]);

    expect(result.totals.sales).toBe(0);
    expect(result.dataSince).toBeNull();
    expect(result.champions.overall).toBeNull();
    expect(yearInReviewToMarkdown(result)).toContain('Aucune donnée pour 2026.');
  });
});

describe('yearInReviewToMarkdown', () => {
  it('renders the headline figures and named champions', () => {
    const md = yearInReviewToMarkdown(
      review([
        sale('card-a', '2026-06-01T16:00:00Z', [{ ...chips, quantity: 2 }, coffee]),
        sale('card-b', '2026-06-02T16:00:00Z', [coffee]),
      ])
    );

    expect(md).toContain('# Rétro 2026 de la cantine');
    expect(md).toContain('- Ventes : **6.00$**');
    expect(md).toContain('1. **Chips** — 2 unités (4.00$)');
    expect(md).toContain('- ☕ Champion du café : **#111 et #222 (ex aequo) — 1 café**');
  });
});
