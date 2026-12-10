UPDATE "flashcards"
SET "back" = $latex$\((1+i)^n\) — converts present worth \(P\) to future worth \(F\) after \(n\) periods.$latex$
WHERE "front" = 'Compound Amount Factor (F/P, i, n)'
  AND "back" = '(1 + i)^n — converts present worth P to future worth F after n periods.';
--> statement-breakpoint
UPDATE "flashcards"
SET "back" = $latex$\(i_{\mathrm{eff}} = \left(1+\frac{r}{m}\right)^m - 1\), where \(m\) is compounding periods per year.$latex$
WHERE "front" = 'Effective Annual Interest Rate from Nominal r'
  AND "back" = 'i_eff = (1 + r/m)^m - 1, where m is compounding periods per year.';
