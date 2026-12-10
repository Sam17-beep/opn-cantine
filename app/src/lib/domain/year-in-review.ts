import type { Announcement } from './entities/announcement.entity';
import type { Employee } from './entities/employee.entity';
import type { RestockEvent } from './entities/restock-event.entity';
import type { TransactionItem } from './entities/transaction.entity';
import { isCashSale } from './constants';
import { LEADERBOARD_TIME_ZONE, startOfYearInZone, zonedParts } from './leaderboard';
import {
  averageBasket,
  lineCategory,
  revenueSplit,
  type CategoryAmounts,
  type TopProduct,
} from './sales-breakdown';
import { attributeTicketRows, type TicketRow } from './ticket-options';

/**
 * Year-in-review ("Rétro de l'année") stats for the end-of-year slideshow.
 *
 * Totals count every sale of the year. People stats and champions only count
 * registered employees: cash sales have nobody behind them, and a card that is
 * no longer registered has no employee number to show.
 */

/** Rough size of one canteen coffee, only used for the litres fun fact. */
export const COFFEE_CUP_LITRES = 0.25;
export const TOP_PRODUCTS_LIMIT = 5;

export const WEEKDAY_LABELS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
export const MONTH_LABELS = [
  'janvier', 'février', 'mars', 'avril', 'mai', 'juin',
  'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre',
];

type ReviewItem = Pick<TransactionItem, 'barcode' | 'name' | 'price' | 'quantity' | 'productId' | 'eventId' | 'optionId'>;

export interface ReviewSale {
  cardNumber: string;
  items: ReviewItem[];
  totalAmount: number;
  timestamp: Date | string;
}

export interface YearInReviewInput {
  year: number;
  transactions: ReviewSale[];
  restockEvents: Pick<RestockEvent, 'productId' | 'productName' | 'quantityAdded' | 'valueAdded' | 'timestamp'>[];
  events: Pick<Announcement, 'id' | 'title' | 'options'>[];
  employees: Pick<Employee, 'cardNumber' | 'employeeNumber'>[];
  generatedAt?: Date;
  timeZone?: string;
}

export interface LocalInstant {
  /** UTC instant, ISO 8601. */
  at: string;
  /** Wall-clock `YYYY-MM-DD HH:MM` in the review's time zone. */
  local: string;
}

export interface DayRecord {
  date: string;
  revenue: number;
  sales: number;
}

export interface Champion {
  employeeNumbers: string[];
  value: number;
  /** True when several employees share the top value. */
  tied: boolean;
}

export interface ProductFan {
  product: string;
  champion: Champion;
}

export interface YearInReview {
  year: number;
  timeZone: string;
  generatedAt: string;
  /** First and last local sale date of the year; null when nothing was sold. */
  dataSince: string | null;
  dataUntil: string | null;
  totals: {
    revenue: number;
    sales: number;
    itemsSold: number;
    coffees: number;
    tickets: number;
    revenueByCategory: CategoryAmounts;
    averageBasket: number;
  };
  products: {
    topByUnits: TopProduct[];
    topByRevenue: TopProduct[];
    distinctSold: number;
  };
  time: {
    busiestWeekday: { weekday: number; label: string; sales: number; revenue: number } | null;
    busiestHour: { hour: number; sales: number } | null;
    busiestMonth: { month: number; label: string; sales: number; revenue: number } | null;
    recordDayByRevenue: DayRecord | null;
    recordDayBySales: DayRecord | null;
    activeDays: number;
  };
  people: {
    activeBuyers: number;
    averageSpendPerBuyer: number;
    medianSpendPerBuyer: number;
    topSpenderAmount: number;
    biggestBasket: { amount: number; items: number } | null;
  };
  events: {
    ticketsSold: number;
    ticketRevenue: number;
    eventsWithSales: number;
    topEventByTickets: { title: string; qty: number; revenue: number } | null;
    topEventByRevenue: { title: string; qty: number; revenue: number } | null;
  };
  fun: {
    coffeeLitres: number;
    firstSale: LocalInstant | null;
    lastSale: LocalInstant | null;
    longestStreak: { days: number; from: string; to: string } | null;
    cash: { revenue: number; sales: number };
    tab: { revenue: number; sales: number };
    earliestSaleTime: string | null;
    latestSaleTime: string | null;
  };
  ops: {
    restocks: number;
    unitsRestocked: number;
    restockValue: number;
    mostRestocked: { name: string; units: number } | null;
  };
  champions: {
    overall: Champion | null;
    mostVisits: Champion | null;
    coffee: Champion | null;
    products: Champion | null;
    productFans: ProductFan[];
  };
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

const pad = (n: number) => String(n).padStart(2, '0');

function finite(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function lineAmount(item: Pick<ReviewItem, 'price' | 'quantity'>): number {
  return finite(Number(item.price) * Number(item.quantity));
}

function lineQty(item: Pick<ReviewItem, 'quantity'>): number {
  const qty = finite(item.quantity);
  return qty > 0 ? qty : 0;
}

/** Instants bounding the calendar `year` in `timeZone`: `[start, end)`. */
export function yearWindow(year: number, timeZone: string = LEADERBOARD_TIME_ZONE) {
  // Mid-year anchors are safely inside the target year whatever the offset.
  return {
    start: startOfYearInZone(new Date(Date.UTC(year, 6, 1)), timeZone),
    end: startOfYearInZone(new Date(Date.UTC(year + 1, 6, 1)), timeZone),
  };
}

interface LocalSale {
  sale: ReviewSale;
  at: Date;
  date: string;
  /** 0 = Monday. */
  weekday: number;
  month: number;
  hour: number;
  minuteOfDay: number;
  local: string;
}

function localize(sale: ReviewSale, at: Date, timeZone: string): LocalSale {
  const p = zonedParts(at, timeZone);
  const date = `${p.year}-${pad(p.month)}-${pad(p.day)}`;
  return {
    sale,
    at,
    date,
    weekday: (new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay() + 6) % 7,
    month: p.month,
    hour: p.hour,
    minuteOfDay: p.hour * 60 + p.minute,
    local: `${date} ${pad(p.hour)}:${pad(p.minute)}`,
  };
}

/** Keys holding the largest value (> 0), compared in cents so float noise can't split a tie. */
function champion(totals: Map<string, number>, employeeNumberOf: Map<string, string>): Champion | null {
  let best = 0;
  let winners: string[] = [];
  for (const [card, value] of totals) {
    const employeeNumber = employeeNumberOf.get(card);
    if (!employeeNumber) continue;
    const cents = Math.round(value * 100);
    if (cents <= 0 || cents < best) continue;
    if (cents > best) {
      best = cents;
      winners = [];
    }
    winners.push(employeeNumber);
  }
  if (winners.length === 0) return null;
  return { employeeNumbers: winners.sort(), value: best / 100, tied: winners.length > 1 };
}

function add(map: Map<string, number>, key: string, amount: number): void {
  map.set(key, (map.get(key) ?? 0) + amount);
}

/** First entry with the highest score; ties keep the earlier one. */
function maxBy<T>(items: T[], score: (item: T) => number): T | null {
  let best: T | null = null;
  for (const item of items) if (best === null || score(item) > score(best)) best = item;
  return best;
}

function dayIndex(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  return Date.UTC(y, m - 1, d) / 86_400_000;
}

function longestStreak(dates: string[]): YearInReview['fun']['longestStreak'] {
  if (dates.length === 0) return null;
  let best = { days: 1, from: dates[0], to: dates[0] };
  let current = { ...best };
  for (let i = 1; i < dates.length; i++) {
    if (dayIndex(dates[i]) - dayIndex(dates[i - 1]) === 1) {
      current = { days: current.days + 1, from: current.from, to: dates[i] };
    } else {
      current = { days: 1, from: dates[i], to: dates[i] };
    }
    if (current.days > best.days) best = current;
  }
  return best;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function formatMinute(minuteOfDay: number): string {
  return `${pad(Math.floor(minuteOfDay / 60))}:${pad(minuteOfDay % 60)}`;
}

/**
 * Products are grouped by name: the same product can sit under several product
 * ids or barcodes (re-created, or lines recorded before `productId` existed),
 * and would otherwise appear twice in the top 5 with split fans.
 */
function productKey(item: Pick<ReviewItem, 'name' | 'productId' | 'barcode'>): string {
  const name = (item.name ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('fr');
  return name ? `name:${name}` : `id:${item.productId || item.barcode.trim()}`;
}

export function computeYearInReview(input: YearInReviewInput): YearInReview {
  const timeZone = input.timeZone ?? LEADERBOARD_TIME_ZONE;
  const { start, end } = yearWindow(input.year, timeZone);
  const inYear = (value: Date | string): Date | null => {
    const at = new Date(value);
    if (Number.isNaN(at.getTime()) || at < start || at >= end) return null;
    return at;
  };

  const sales: LocalSale[] = [];
  for (const sale of input.transactions) {
    const at = inYear(sale.timestamp);
    if (at) sales.push(localize(sale, at, timeZone));
  }
  sales.sort((a, b) => a.at.getTime() - b.at.getTime());

  const employeeNumberOf = new Map(input.employees.map((e) => [e.cardNumber, e.employeeNumber]));

  // --- per-line aggregation -------------------------------------------------
  let itemsSold = 0;
  let coffees = 0;
  let tickets = 0;
  const productStats = new Map<string, TopProduct>();
  const productUnitsByCard = new Map<string, Map<string, number>>();
  const ticketRows: TicketRow[] = [];

  const spendByCard = new Map<string, number>();
  const visitsByCard = new Map<string, number>();
  const coffeesByCard = new Map<string, number>();
  const productSpendByCard = new Map<string, number>();

  const byDay = new Map<string, DayRecord>();
  const byWeekday = Array.from({ length: 7 }, () => ({ sales: 0, revenue: 0 }));
  const byMonth = Array.from({ length: 12 }, () => ({ sales: 0, revenue: 0 }));
  const byHour = new Array<number>(24).fill(0);
  const cash = { revenue: 0, sales: 0 };
  const tab = { revenue: 0, sales: 0 };
  let biggestBasket: { amount: number; items: number } | null = null;

  for (const local of sales) {
    const { sale } = local;
    const amount = finite(sale.totalAmount);
    const isPerson = !isCashSale(sale.cardNumber);

    const day = byDay.get(local.date) ?? { date: local.date, revenue: 0, sales: 0 };
    day.revenue += amount;
    day.sales += 1;
    byDay.set(local.date, day);
    byWeekday[local.weekday].sales += 1;
    byWeekday[local.weekday].revenue += amount;
    byMonth[local.month - 1].sales += 1;
    byMonth[local.month - 1].revenue += amount;
    byHour[local.hour] += 1;

    const channel = isPerson ? tab : cash;
    channel.revenue += amount;
    channel.sales += 1;

    let basketItems = 0;
    for (const item of sale.items ?? []) {
      const qty = lineQty(item);
      basketItems += qty;
      itemsSold += qty;
      const category = lineCategory(item.barcode);
      if (category === 'coffee') {
        coffees += qty;
        if (isPerson) add(coffeesByCard, sale.cardNumber, qty);
      } else if (category === 'ticket') {
        tickets += qty;
        ticketRows.push({
          eventId: item.eventId ?? null,
          optionId: item.optionId ?? null,
          name: item.name,
          qty,
          revenue: lineAmount(item),
        });
      } else if (category === 'product' && qty > 0) {
        const key = productKey(item);
        const displayName = (item.name ?? '').trim();
        const stats = productStats.get(key) ?? { name: displayName, qty: 0, revenue: 0 };
        stats.name = displayName || stats.name;
        stats.qty += qty;
        stats.revenue += lineAmount(item);
        productStats.set(key, stats);
        if (isPerson) {
          add(productSpendByCard, sale.cardNumber, lineAmount(item));
          const perCard = productUnitsByCard.get(key) ?? new Map<string, number>();
          add(perCard, sale.cardNumber, qty);
          productUnitsByCard.set(key, perCard);
        }
      }
    }

    if (isPerson) {
      add(spendByCard, sale.cardNumber, amount);
      add(visitsByCard, sale.cardNumber, 1);
      if (amount > 0 && (!biggestBasket || amount > biggestBasket.amount)) {
        biggestBasket = { amount: round2(amount), items: basketItems };
      }
    }
  }

  // --- products -------------------------------------------------------------
  const productEntries = [...productStats.entries()];
  const rounded = (p: TopProduct): TopProduct => ({ ...p, revenue: round2(p.revenue) });
  const byUnits = [...productEntries]
    .sort(([, a], [, b]) => b.qty - a.qty || b.revenue - a.revenue)
    .slice(0, TOP_PRODUCTS_LIMIT);
  const topByRevenue = productEntries
    .map(([, p]) => p)
    .sort((a, b) => b.revenue - a.revenue || b.qty - a.qty)
    .slice(0, TOP_PRODUCTS_LIMIT)
    .map(rounded);

  // --- time -----------------------------------------------------------------
  const days = [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date));
  const roundDay = (d: DayRecord | null) => (d ? { ...d, revenue: round2(d.revenue) } : null);
  const weekday = maxBy(byWeekday.map((w, i) => ({ ...w, i })).filter((w) => w.sales > 0), (w) => w.sales);
  const month = maxBy(byMonth.map((m, i) => ({ ...m, i })).filter((m) => m.sales > 0), (m) => m.revenue);
  const hour = maxBy(byHour.map((count, h) => ({ hour: h, sales: count })).filter((h) => h.sales > 0), (h) => h.sales);

  // --- people ---------------------------------------------------------------
  const buyerTotals = [...spendByCard.values()].filter((v) => v > 0);
  const buyerSum = buyerTotals.reduce((sum, v) => sum + v, 0);

  // --- events ---------------------------------------------------------------
  const byEvent = attributeTicketRows(ticketRows, input.events);
  const eventStats = input.events
    .filter((e) => e.id && byEvent[e.id])
    .map((e) => ({ title: e.title, qty: byEvent[e.id as string].qty, revenue: byEvent[e.id as string].revenue }));
  const ticketRevenue = ticketRows.reduce((sum, row) => sum + row.revenue, 0);

  // --- ops ------------------------------------------------------------------
  const restocks = input.restockEvents.filter((r) => inYear(r.timestamp));
  const restockedUnits = new Map<string, { name: string; units: number }>();
  for (const r of restocks) {
    const entry = restockedUnits.get(r.productId) ?? { name: r.productName, units: 0 };
    entry.units += finite(r.quantityAdded);
    entry.name = r.productName || entry.name;
    restockedUnits.set(r.productId, entry);
  }

  // --- fun ------------------------------------------------------------------
  // A loop, not Math.min(...spread): spreading one argument per sale can overflow the stack.
  let earliest = Infinity;
  let latest = -Infinity;
  for (const s of sales) {
    earliest = Math.min(earliest, s.minuteOfDay);
    latest = Math.max(latest, s.minuteOfDay);
  }
  const first = sales[0];
  const last = sales[sales.length - 1];
  const instant = (s: LocalSale | undefined): LocalInstant | null =>
    s ? { at: s.at.toISOString(), local: s.local } : null;

  return {
    year: input.year,
    timeZone,
    generatedAt: (input.generatedAt ?? new Date()).toISOString(),
    dataSince: first?.date ?? null,
    dataUntil: last?.date ?? null,
    totals: {
      revenue: round2(sales.reduce((sum, s) => sum + finite(s.sale.totalAmount), 0)),
      sales: sales.length,
      itemsSold,
      coffees,
      tickets,
      revenueByCategory: revenueSplit(sales.map((s) => s.sale)),
      averageBasket: averageBasket(sales.map((s) => s.sale)),
    },
    products: {
      topByUnits: byUnits.map(([, p]) => rounded(p)),
      topByRevenue,
      distinctSold: productStats.size,
    },
    time: {
      busiestWeekday: weekday
        ? { weekday: weekday.i, label: WEEKDAY_LABELS[weekday.i], sales: weekday.sales, revenue: round2(weekday.revenue) }
        : null,
      busiestHour: hour,
      busiestMonth: month
        ? { month: month.i + 1, label: MONTH_LABELS[month.i], sales: month.sales, revenue: round2(month.revenue) }
        : null,
      recordDayByRevenue: roundDay(maxBy(days, (d) => d.revenue)),
      recordDayBySales: roundDay(maxBy(days, (d) => d.sales)),
      activeDays: days.length,
    },
    people: {
      activeBuyers: buyerTotals.length,
      averageSpendPerBuyer: buyerTotals.length ? round2(buyerSum / buyerTotals.length) : 0,
      medianSpendPerBuyer: round2(median(buyerTotals)),
      topSpenderAmount: round2(Math.max(0, ...buyerTotals)),
      biggestBasket,
    },
    events: {
      ticketsSold: tickets,
      ticketRevenue: round2(ticketRevenue),
      eventsWithSales: eventStats.length,
      topEventByTickets: maxBy(eventStats, (e) => e.qty),
      topEventByRevenue: maxBy(eventStats, (e) => e.revenue),
    },
    fun: {
      coffeeLitres: round2(coffees * COFFEE_CUP_LITRES),
      firstSale: instant(first),
      lastSale: instant(last),
      longestStreak: longestStreak(days.map((d) => d.date)),
      cash: { revenue: round2(cash.revenue), sales: cash.sales },
      tab: { revenue: round2(tab.revenue), sales: tab.sales },
      earliestSaleTime: sales.length ? formatMinute(earliest) : null,
      latestSaleTime: sales.length ? formatMinute(latest) : null,
    },
    ops: {
      restocks: restocks.length,
      unitsRestocked: restocks.reduce((sum, r) => sum + finite(r.quantityAdded), 0),
      restockValue: round2(restocks.reduce((sum, r) => sum + finite(r.valueAdded), 0)),
      mostRestocked: maxBy([...restockedUnits.values()], (r) => r.units),
    },
    champions: {
      overall: champion(spendByCard, employeeNumberOf),
      mostVisits: champion(visitsByCard, employeeNumberOf),
      coffee: champion(coffeesByCard, employeeNumberOf),
      products: champion(productSpendByCard, employeeNumberOf),
      productFans: byUnits.flatMap(([key, p]) => {
        const fan = champion(productUnitsByCard.get(key) ?? new Map(), employeeNumberOf);
        return fan ? [{ product: p.name, champion: fan }] : [];
      }),
    },
  };
}
