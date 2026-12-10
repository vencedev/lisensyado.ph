UPDATE "flashcards"
SET "front" = $latex$Compound Amount Factor \((F/P, i, n)\)$latex$
WHERE "front" = 'Compound Amount Factor (F/P, i, n)'
  AND "back" = $latex$\((1+i)^n\) — converts present worth \(P\) to future worth \(F\) after \(n\) periods.$latex$;
--> statement-breakpoint
UPDATE "flashcards"
SET "front" = $latex$Effective Annual Interest Rate from Nominal \(r\)$latex$
WHERE "front" = 'Effective Annual Interest Rate from Nominal r'
  AND "back" = $latex$\(i_{\mathrm{eff}} = \left(1+\frac{r}{m}\right)^m - 1\), where \(m\) is compounding periods per year.$latex$;
