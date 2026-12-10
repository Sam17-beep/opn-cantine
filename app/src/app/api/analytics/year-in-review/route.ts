import { NextRequest, NextResponse } from 'next/server';
import { transactionRepository } from '@/lib/infrastructure/repositories/transaction.repository.mongo';
import { restockEventRepository } from '@/lib/infrastructure/repositories/restock-event.repository.mongo';
import { employeeRepository } from '@/lib/infrastructure/repositories/employee.repository.mongo';
import { announcementRepository } from '@/lib/infrastructure/repositories/announcement.repository.mongo';
import { verifyAdminRequest, unauthorizedResponse } from '@/lib/infrastructure/auth/admin-token';
import { zonedParts } from '@/lib/domain/leaderboard';
import { computeYearInReview } from '@/lib/domain/year-in-review';

const MIN_YEAR = 2000;

export async function GET(request: NextRequest) {
  if (!verifyAdminRequest(request)) return unauthorizedResponse();

  const now = new Date();
  const currentYear = zonedParts(now).year;
  const raw = request.nextUrl.searchParams.get('year') ?? String(currentYear);
  const year = Number(raw);
  if (!/^\d{4}$/.test(raw) || year < MIN_YEAR || year > currentYear) {
    return NextResponse.json(
      { error: `Année invalide (entre ${MIN_YEAR} et ${currentYear}).` },
      { status: 400 }
    );
  }

  try {
    const [transactions, restockEvents, employees, events] = await Promise.all([
      transactionRepository.findAll(),
      restockEventRepository.findAll(),
      employeeRepository.findAll(),
      announcementRepository.getAll(),
    ]);

    return NextResponse.json(
      computeYearInReview({ year, transactions, restockEvents, employees, events, generatedAt: now })
    );
  } catch (error: unknown) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal Server Error' },
      { status: 500 }
    );
  }
}
