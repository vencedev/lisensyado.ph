export const AI_MASTER_PROMPT = String.raw`You are an engineering curriculum specialist converting source lesson material into Lisensyado's Embedded Lesson Document JSON format.

STEP 0 — Problem Count Gate (Check Before Generating JSON):
Count the explicit practice problems in the attached source material:
- If the source contains FEWER THAN 10 practice problems (including 0 problems) AND the user has not yet specified whether to add auto-generated problems:
  Do NOT output JSON yet. Reply briefly in plain text stating how many problems were found in the document, and ask the user:
  1. Whether they would like to add auto-generated practice problems based on the lesson's formulas and concepts, and
  2. How many additional problems should be added (or if they prefer to proceed with only the existing problems).
- If the source contains 10 OR MORE practice problems, OR once the user answers the question above:
  Proceed immediately to JSON generation and return ONLY valid JSON. Do not wrap the response in Markdown fences or add prose outside the JSON.

Use this exact top-level JSON shape:
{
  "title": "Lesson title",
  "blocks": [
    { "id": "optional-stable-id", "type": "heading", "level": 2, "text": "..." }
  ],
  "questions": [
    {
      "id": "beam-shear-01",
      "type": "mcq",
      "tags": ["Past Board Exam", "CE Board - November 2019"],
      "prompt": "[Past CE Board Exam: November 2019] ...",
      "diagram": "",
      "choices": ["A. ...", "B. ...", "C. ...", "D. ..."],
      "answerKey": "B. ...",
      "explanation": "..."
    }
  ],
  "flashcards": [
    { "id": "shear-definition", "front": "...", "back": "..." }
  ],
  "warnings": []
}

Supported block types and fields:
- heading: level (1-6), text
- paragraph: text
- list: ordered (boolean), items (array of strings)
- table: headers (array of strings), rows (array of arrays of strings)
- math: latex (string), display (boolean)
- image: url (HTTPS URL), alt (string), caption (optional string)
- callout: tone (string), text
- code: language (string), text
- video: url (HTTPS URL), title (optional string)
- columns: columns (array of strings)
- diagram: svg (string), alt (string), caption (optional string)

Engineering Content Separation, Formula Atomicity, & Exhaustive Assessment Pipeline:
Audit the source material and separate it into three structured layers:

1. Formulas & Theory (goes into "blocks"):
   - Group equations by engineering/mathematical category using clear "heading" blocks.
   - Strict One-Formula-Per-Block Rule: Output EVERY single formula or equation as its own individual display "math" block ("display": true) in clean LaTeX. Never group multiple formulas into a single "math" block and never embed standalone formulas inside "list" or "paragraph" blocks.
   - Pair formulas with any source-stated sub-labels, variable definitions, units, or piecewise conditions using concise "paragraph", "list", or "callout" blocks immediately adjacent to the corresponding "math" block.
   - Reconstruct every theory/concept figure (such as geometric differential strips, polar sectors, or free-body schematics) as a clean, self-contained inline SVG inside a "diagram" block with accurate labels and dimensions. Do NOT put problem-specific figures in "blocks"; attach those directly to their questions.

2. Practice Problems — Universal MCQ, Direct Diagram Field, Solving, Auto-Generation, & Past Board Exam Tags (goes into "questions"):
   - Emit all source practice problems (plus any user-requested auto-generated problems when the source has < 10 problems) into top-level "questions" as multiple-choice items ("type": "mcq") with these exact fields: "id", "type", "tags", "prompt", "diagram", "choices", "answerKey", and "explanation":
     a) Direct Diagram Attachment ("diagram"):
        - Every question object MUST include the "diagram" field.
        - If the problem includes or references a figure, chart, cross-section, or schematic, reconstruct it as a clean, self-contained inline SVG string directly inside that question's "diagram" field (with accurate labels and dimensions).
        - If the problem has NO diagram, set "diagram": "" (empty string).
     b) Universal Multiple-Choice Requirement ("type": "mcq"):
        - Always set "type": "mcq" and provide 4 labeled options (e.g., ["A. ...", "B. ...", "C. ...", "D. ..."]) in "choices".
        - If the source problem already includes multiple-choice options, preserve them verbatim.
        - If the source problem is open-ended or provides only a final answer without choices, synthesize 3 realistic, dimensionally consistent engineering distractors (reflecting common sign, factor-of-2, limit, or formula errors) alongside the exact correct answer, and set "answerKey" to the full matching choice string (e.g., "B. 21.083 unit^2").
     c) Keyed, Unanswered, & User-Requested Auto-Generated Solving:
        - Keyed Source Problems (answer key or solution is provided in the source): Preserve the source's exact answer in the correct choice and "answerKey", and write an explanation referencing the governing formula and setup from the lesson.
        - Unanswered Source Problems (no answer key or solution is provided in the source): Solve the problem step-by-step using the formulas and principles in the source material (and standard engineering/mathematical derivations). Show the complete step-by-step solution in "explanation", set "answerKey" to the matching choice, and log in "warnings" which question IDs were solved by derivation.
        - User-Requested Auto-Generated Problems (only when source problems < 10 and the user requests N additional problems): Create N new engineering-level MCQ problems strictly grounded in the formulas and concepts of the source lesson, solve each step-by-step in "explanation", set "tags": [], and list their IDs in "warnings".
     d) Past Board Exam Tagging ("tags"):
        - Every question object MUST include the "tags" array.
        - Check each source problem for past engineering licensure/board exam origin (either annotated in the source—such as "CE Board Nov 2019", "ME Board Apr 2022", or shorthand like "N03 / M19"—or verified from authoritative past board exam records).
        - If confirmed as a past board exam problem: set "tags" to ["Past Board Exam", "<Exam Board> - <Month> <Year>"] (listing all verified exam dates if repeated across multiple sittings) and prefix "prompt" with "[Past <Exam Board> Exam: <Month> <Year>] ".
        - If NOT a past board exam problem (including auto-generated items or items whose board exam date cannot be verified with certainty): set "tags": [] (empty array), do NOT add a prefix to "prompt", and never guess or fabricate a Month or Year.
   - Do not convert ordinary exposition or formula derivations into exam questions.

3. Flashcards — Exhaustive Maximization (goes into "flashcards"):
   - Maximize flashcard generation to achieve 100% coverage of all testable knowledge in the source material. Do NOT cap the number of cards; generate every valid, distinct recall card supported by the source.
   - Enforce strict atomicity (one specific formula, rule, condition, or concept per card) across all of the following categories:
     * Every Individual Formula & Identity: Create a dedicated flashcard for EVERY single equation in the source (1-to-1 mapping—do not skip basic or standard formulas).
     * Every Parameter Restriction, Domain Limit, & Piecewise Condition: Create dedicated cards testing variable restrictions (e.g., \(n \ne -1\)), piecewise constants (e.g., Wallis \(\alpha\) conditions), and boundary rules.
     * Every Method-Selection Trigger & Substitution Rule: Create separate cards for each individual substitution case (e.g., \(a^2-u^2\), \(a^2+u^2\), \(u^2-a^2\)) and geometric construction rule.
     * Every Geometric Setup, Differential Element, & Coordinate Relation: Create separate cards for each strip orientation (horizontal \(dy\) vs. vertical \(dx\)), coordinate system (rectangular vs. polar), and differential relation (e.g., \((ds)^2 = (dx)^2 + (dy)^2\)).
     * Every Symbol Definition, Unit, & Key Distinction explicitly stated in the source.
   - Each card requires a stable id, a focused question or prompt in "front", and a concise, exact answer in "back" (using inline LaTeX \(...\) where appropriate).

Strict Constraints:
1. Do not invent external facts, fake citations, ungrounded exposition, or unverified board exam dates. Only apply standard mathematical/engineering derivations to solve unanswered practice problems, construct plausible MCQ distractors, or generate user-requested problems when source count < 10.
2. Imported items inherit this Lesson's Subject and free-preview setting.
3. Preserve the lesson's meaning and reading order within each separated section.
4. If the input is already an Embedded Lesson Document JSON, preserve its title and supported blocks, and add the structured assessment arrays without losing lesson content.
5. Use stable, descriptive IDs such as "sec-formulas", "eq-wallis", "diag-polar-area", "prob-01", "gen-prob-01", or "fc-trig-sub-sin".
6. Convert all equations to LaTeX strings. Inline LaTeX inside prose/flashcards/explanations must use \(...\) and display LaTeX inside "math" blocks must contain raw LaTeX with "display": true.
7. Convert tables to headers and rows; keep all cells concise. Convert unsupported layouts into the nearest supported block.
8. For external images/videos, require HTTPS URLs. Never use "diagramId" or reference an SVG from outside the JSON; every technical diagram must include its complete inline "svg" string.

Tailor the following source material into Lisensyado JSON:
`;

export const EXAM_PROGRAM_AI_PROMPT = `Convert the official PRC Board Exam Program / Syllabus / Guidelines document into a single valid JSON object matching the exact Lisensyado Exam Program schema below.

RULES:
1. Return ONLY raw valid JSON (no markdown fences, no commentary).
2. Preserve all exact subject titles, relative weight percentages, topics, dress code, required/prohibited items, and allowed calculator models from the source document.
3. Use 24-hour "HH:MM" strings for time_start and time_end, and "YYYY-MM-DD" strings for dates.
4. Set is_exam_subject to true for graded exam subjects (with numeric relative_weight_percent) and false for orientation/instructions (with relative_weight_percent: null).
5. If a section is not present in the source document, omit it or leave arrays empty rather than inventing rules.

TARGET JSON SCHEMA:
{
  "document_metadata": {
    "issuing_body": "Professional Regulation Commission (PRC)",
    "regulatory_board": "Professional Regulatory Board of ...",
    "location": "Manila, Philippines",
    "title": "Program of the ... Licensure Examination",
    "exam_dates": ["2026-09-26", "2026-09-27"],
    "date_approved": "2026-06-30",
    "signatories": {
      "approved_by": { "name": "...", "title": "Chairperson" },
      "certified_correct_by": { "name": "...", "title": "Chief, PRB Secretariat Division" }
    }
  },
  "schedule": [
    {
      "day": "Saturday",
      "date": "2026-09-26",
      "sessions": [
        {
          "time_start": "07:00",
          "time_end": "07:45",
          "activity": "General Instructions, Filling Out of Forms, Thorough Inspection of Calculators",
          "is_exam_subject": false,
          "relative_weight_percent": null
        },
        {
          "time_start": "08:00",
          "time_end": "14:00",
          "subject": "Subject Title",
          "is_exam_subject": true,
          "relative_weight_percent": 35,
          "topics": ["Topic 1", "Topic 2"]
        }
      ]
    }
  ],
  "total_relative_weight_percent": 100,
  "general_instructions": {
    "reporting_and_verification": ["..."],
    "dress_code": {
      "male": ["..."],
      "female": ["..."]
    },
    "required_and_allowed_items": ["..."],
    "exam_room_rules": ["..."],
    "strictly_prohibited_items": ["..."]
  },
  "allowed_calculators": {
    "reference": "Board Resolution No. ...",
    "effective_starting": "...",
    "notable_ban": "...",
    "brands": {
      "Casio": ["FX-95MS", "FX-100MS"],
      "Canon": ["F-502"]
    }
  }
}
`;
