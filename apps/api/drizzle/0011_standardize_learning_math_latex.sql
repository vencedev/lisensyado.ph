UPDATE "lessons"
SET "body_markdown" = $latex$For compound interest, \(F = P(1+i)^n\), where \(P\) is present worth, \(i\) is effective interest per period, and \(n\) is the number of compounding periods.$latex$
WHERE "title" = 'Engineering Economy: Simple & Compound Interest'
  AND "body_markdown" = 'For compound interest, F = P(1 + i)^n where P is present worth, i is effective interest per period, and n is the number of compounding periods.';
--> statement-breakpoint
UPDATE "questions"
SET "explanation" = $latex$\(F = 10{,}000 \times (1.08)^2 = 11{,}664.00\).$latex$
WHERE "prompt" = 'If PHP 10,000 is invested at 8% compounded annually for 2 years, what is the compound amount?'
  AND "explanation" = 'F = 10,000 * (1.08)^2 = 11,664.00.';
--> statement-breakpoint
UPDATE "questions"
SET "prompt" = $latex$A line has a slope of \(3/4\). What is its angle of inclination in degrees (round to 2 decimal places)?$latex$,
    "explanation" = $latex$\(\arctan\left(\frac{3}{4}\right) = 36.8699^\circ \approx 36.87^\circ\).$latex$
WHERE "prompt" = 'A line has a slope of 3/4. What is its angle of inclination in degrees (round to 2 decimal places)?'
  AND "explanation" = 'arctan(3/4) = 36.8699 degrees -> 36.87.';
