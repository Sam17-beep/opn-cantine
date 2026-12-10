import type { Champion, YearInReview } from './year-in-review';

function money(value: number): string {
  return `${value.toFixed(2)}$`;
}

function count(value: number): string {
  return value.toLocaleString('fr-CA');
}

function plural(n: number, word: string): string {
  return `${count(n)} ${word}${n > 1 ? 's' : ''}`;
}

function who(c: Champion): string {
  const names = c.employeeNumbers.map((n) => `#${n}`).join(' et ');
  return c.tied ? `${names} (ex aequo)` : names;
}

function line(label: string, value: string | null | undefined): string[] {
  return value ? [`- ${label} : **${value}**`] : [];
}

/** Slide-ready French Markdown for the year-in-review payload. */
export function yearInReviewToMarkdown(review: YearInReview): string {
  const { totals, products, time, people, events, fun, ops, champions } = review;
  const out: string[] = [`# Rétro ${review.year} de la cantine`, ''];

  if (totals.sales === 0) {
    out.push(`Aucune donnée pour ${review.year}.`);
    return out.join('\n') + '\n';
  }

  out.push(`_Données du ${review.dataSince} au ${review.dataUntil}_`, '');

  out.push(
    '## En chiffres',
    ...line('Ventes', money(totals.revenue)),
    ...line('Transactions', count(totals.sales)),
    ...line('Articles vendus', count(totals.itemsSold)),
    ...line('Cafés servis', count(totals.coffees)),
    ...line('Billets vendus', count(totals.tickets)),
    ...line('Panier moyen', money(totals.averageBasket)),
    ...line(
      'Répartition',
      `produits ${money(totals.revenueByCategory.product)} · billets ${money(
        totals.revenueByCategory.ticket
      )} · café ${money(totals.revenueByCategory.coffee)}${
        totals.revenueByCategory.other > 0 ? ` · autre ${money(totals.revenueByCategory.other)}` : ''
      }`
    ),
    ''
  );

  if (products.topByUnits.length > 0) {
    out.push('## Top produits', '');
    products.topByUnits.forEach((p, i) => out.push(`${i + 1}. **${p.name}** — ${plural(p.qty, 'unité')} (${money(p.revenue)})`));
    out.push('', ...line('Plus gros revenu', products.topByRevenue[0] ? `${products.topByRevenue[0].name} (${money(products.topByRevenue[0].revenue)})` : null));
    out.push(...line('Produits différents vendus', count(products.distinctSold)), '');
  }

  out.push(
    '## Quand ?',
    ...line('Jour le plus achalandé', time.busiestWeekday && `le ${time.busiestWeekday.label} (${plural(time.busiestWeekday.sales, 'vente')})`),
    ...line('Heure de pointe', time.busiestHour && `${time.busiestHour.hour}h (${plural(time.busiestHour.sales, 'vente')})`),
    ...line('Meilleur mois', time.busiestMonth && `${time.busiestMonth.label} (${money(time.busiestMonth.revenue)})`),
    ...line('Journée record ($)', time.recordDayByRevenue && `${time.recordDayByRevenue.date} (${money(time.recordDayByRevenue.revenue)})`),
    ...line('Journée record (ventes)', time.recordDayBySales && `${time.recordDayBySales.date} (${plural(time.recordDayBySales.sales, 'vente')})`),
    ...line('Jours ouverts', count(time.activeDays)),
    ''
  );

  out.push(
    '## Les gens',
    ...line('Acheteurs actifs', count(people.activeBuyers)),
    ...line('Dépense moyenne par personne', money(people.averageSpendPerBuyer)),
    ...line('Dépense médiane par personne', money(people.medianSpendPerBuyer)),
    ...line('Plus grosse dépense annuelle', money(people.topSpenderAmount)),
    ...line('Plus gros panier', people.biggestBasket && `${money(people.biggestBasket.amount)} (${plural(people.biggestBasket.items, 'article')})`),
    ''
  );

  if (events.ticketsSold > 0) {
    out.push(
      '## Événements',
      ...line('Billets vendus', `${count(events.ticketsSold)} (${money(events.ticketRevenue)})`),
      ...line('Événements avec ventes', count(events.eventsWithSales)),
      ...line('Le plus populaire', events.topEventByTickets && `${events.topEventByTickets.title} (${plural(events.topEventByTickets.qty, 'billet')})`),
      ...line('Le plus payant', events.topEventByRevenue && `${events.topEventByRevenue.title} (${money(events.topEventByRevenue.revenue)})`),
      ''
    );
  }

  out.push(
    '## Le saviez-vous ?',
    ...line('Café bu', fun.coffeeLitres > 0 ? `≈ ${count(fun.coffeeLitres)} litres` : null),
    ...line('Première vente', fun.firstSale?.local),
    ...line('Dernière vente', fun.lastSale?.local),
    ...line('Plus longue série', fun.longestStreak && `${plural(fun.longestStreak.days, 'jour')} d'affilée (${fun.longestStreak.from} → ${fun.longestStreak.to})`),
    ...line('Vente la plus matinale', fun.earliestSaleTime),
    ...line('Vente la plus tardive', fun.latestSaleTime),
    ...line('Ardoise vs comptant', `${money(fun.tab.revenue)} (${count(fun.tab.sales)}) vs ${money(fun.cash.revenue)} (${count(fun.cash.sales)})`),
    ''
  );

  if (ops.restocks > 0) {
    out.push(
      '## En coulisses',
      ...line('Réapprovisionnements', count(ops.restocks)),
      ...line('Unités ajoutées', count(ops.unitsRestocked)),
      ...line('Valeur ajoutée', money(ops.restockValue)),
      ...line('Le plus réapprovisionné', ops.mostRestocked && `${ops.mostRestocked.name} (${plural(ops.mostRestocked.units, 'unité')})`),
      ''
    );
  }

  const championLines = [
    ...line('🏆 Plus gros client', champions.overall && `${who(champions.overall)} — ${money(champions.overall.value)}`),
    ...line('🚪 Plus de visites', champions.mostVisits && `${who(champions.mostVisits)} — ${plural(champions.mostVisits.value, 'visite')}`),
    ...line('☕ Champion du café', champions.coffee && `${who(champions.coffee)} — ${plural(champions.coffee.value, 'café')}`),
    ...line('🍫 Roi des collations', champions.products && `${who(champions.products)} — ${money(champions.products.value)}`),
    ...champions.productFans.flatMap((f) =>
      line(`⭐ Fan #1 de ${f.product}`, `${who(f.champion)} — ${plural(f.champion.value, 'unité')}`)
    ),
  ];
  if (championLines.length > 0) out.push('## Champions', ...championLines, '');

  return out.join('\n');
}
