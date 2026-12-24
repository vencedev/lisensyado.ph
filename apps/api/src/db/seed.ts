import { eq } from 'drizzle-orm';
import { createDatabase } from './index.js';
import {
  exams,
  flashcards,
  lessons,
  programs,
  questions,
  subjects,
  subscriptionPlans,
} from './schema.js';

if (process.env.NODE_ENV !== 'production') {
  try {
    process.loadEnvFile('../../.env');
  } catch { }
}

if (process.env.NODE_ENV === 'production') {
  throw new Error('db:seed is for development only and cannot run in production');
}

const url = process.env.DATABASE_URL;
if (!url) {
  throw new Error('DATABASE_URL is required to run db:seed');
}

const { db, pool } = createDatabase(url);

try {
  await db
    .insert(programs)
    .values({
      code: 'CE',
      name: 'Civil Engineering',
      description:
        'Self-paced review for the Civil Engineering Licensure Examination (CELE).',
      isActive: true,
    })
    .onConflictDoNothing({ target: programs.code });

  const [ce] = await db
    .select({ id: programs.id })
    .from(programs)
    .where(eq(programs.code, 'CE'))
    .limit(1);

  if (ce) {
    await db
      .insert(subjects)
      .values([
        {
          programId: ce.id,
          code: 'MSTE',
          name: 'Mathematics, Surveying, and Transportation Engineering',
          sortOrder: 1,
        },
        {
          programId: ce.id,
          code: 'HGE',
          name: 'Hydraulics and Geotechnical Engineering',
          sortOrder: 2,
        },
        {
          programId: ce.id,
          code: 'SEC',
          name: 'Structural Engineering and Construction',
          sortOrder: 3,
        },
      ])
      .onConflictDoNothing();

    const [mste] = await db
      .select({ id: subjects.id })
      .from(subjects)
      .where(eq(subjects.code, 'MSTE'))
      .limit(1);

    if (mste) {
      const existingLessons = await db
        .select({ id: lessons.id })
        .from(lessons)
        .where(eq(lessons.subjectId, mste.id))
        .limit(1);

      if (existingLessons.length === 0) {
        await db.insert(lessons).values([
          {
            subjectId: mste.id,
            title: 'Engineering Economy: Simple & Compound Interest',
            summary:
              'Core cash-flow equivalence formulas used across CELE MSTE problems.',
            bodyMarkdown: String.raw`For compound interest, \(F = P(1+i)^n\), where \(P\) is present worth, \(i\) is effective interest per period, and \(n\) is the number of compounding periods.`,
            isFreePreview: true,
            sortOrder: 1,
          },
          {
            subjectId: mste.id,
            title: 'Highway Horizontal Curves & Superelevation',
            summary:
              'Full subscriber module on simple, compound, and spiral curves.',
            bodyMarkdown: 'Subscriber-only lesson content.',
            isFreePreview: false,
            sortOrder: 2,
          },
        ]);

        await db.insert(questions).values([
          {
            subjectId: mste.id,
            type: 'mcq',
            prompt:
              'If PHP 10,000 is invested at 8% compounded annually for 2 years, what is the compound amount?',
            choicesJson: JSON.stringify([
              'PHP 11,600.00',
              'PHP 11,664.00',
              'PHP 11,800.00',
              'PHP 12,000.00',
            ]),
            answerKey: 'PHP 11,664.00',
            explanation: String.raw`\(F = 10{,}000 \times (1.08)^2 = 11{,}664.00\).`,
            isFreePreview: true,
            version: 1,
          },
          {
            subjectId: mste.id,
            type: 'numerical',
            prompt: String.raw`A line has a slope of \(3/4\). What is its angle of inclination in degrees (round to 2 decimal places)?`,
            choicesJson: null,
            answerKey: '36.87',
            explanation: String.raw`\(\arctan\left(\frac{3}{4}\right) = 36.8699^\circ \approx 36.87^\circ\).`,
            isFreePreview: true,
            version: 1,
          },
        ]);

        await db.insert(flashcards).values([
          {
            subjectId: mste.id,
            front: String.raw`Compound Amount Factor \((F/P, i, n)\)`,
            back: String.raw`\((1+i)^n\) — converts present worth \(P\) to future worth \(F\) after \(n\) periods.`,
            isFreePreview: true,
            sortOrder: 1,
          },
          {
            subjectId: mste.id,
            front: String.raw`Effective Annual Interest Rate from Nominal \(r\)`,
            back: String.raw`\(i_{\mathrm{eff}} = \left(1+\frac{r}{m}\right)^m - 1\), where \(m\) is compounding periods per year.`,
            isFreePreview: true,
            sortOrder: 2,
          },
        ]);
      }
    }

    const existingExam = await db
      .select({ id: exams.id })
      .from(exams)
      .where(eq(exams.programId, ce.id))
      .limit(1);

    if (existingExam.length === 0) {
      await db.insert(exams).values({
        programId: ce.id,
        title: 'CELE Diagnostic Mini-Exam',
        description:
          'Timed free-preview formal exam with server-enforced deadline and per-subject breakdown.',
        durationMinutes: 10,
        isFreePreview: true,
        isPublished: true,
      });
    }

    const existingPlan = await db
      .select({ id: subscriptionPlans.id })
      .from(subscriptionPlans)
      .where(eq(subscriptionPlans.programId, ce.id))
      .limit(1);

    if (existingPlan.length === 0) {
      await db.insert(subscriptionPlans).values({
        programId: ce.id,
        name: 'CE 6-Month Review Pass',
        pricePhp: 1499,
        durationDays: 180,
        qrImageUrl: '/qr-placeholder.svg',
        isActive: true,
      });
    }
  }
  console.log('Seeded CE program, subjects, and free-preview content.');
} finally {
  await pool.end();
}
