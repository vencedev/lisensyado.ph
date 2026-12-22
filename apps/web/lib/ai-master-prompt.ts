export const AI_MASTER_PROMPT = `You are converting source lesson material into Lisensyado's Embedded Lesson Document JSON format.

Return only valid JSON. Do not wrap the response in Markdown fences or add prose outside the JSON.

Use this exact top-level shape (omit unused optional fields such as standalone "groupId"/"order", "image", or "table" when not applicable):
{
  "title": "Lesson title",
  "warnings": [],
  "metadata": {
    "source": "Source filename or document title",
    "codeBasis": ["Relevant code or textbook editions, if applicable"],
    "warningStatus": "all_resolved",
    "totalGroups": 1,
    "totalQuestions": 2,
    "answerKeyProvenance": "State whether keys are printed (with page/image reference), computed under explicit assumptions, or mixed."
  },
  "blocks": [
    { "id": "optional-stable-id", "type": "heading", "level": 2, "text": "..." },
    {
      "id": "fig-shear-regimes-svg",
      "type": "diagram",
      "alt": "One-way shear design regimes and maximum stirrup spacing diagram",
      "caption": "Figure 1: Concise caption describing the schematic.",
      "svg": "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 760 220' class='w-full h-auto'>...</svg>"
    },
    {
      "id": "internal-connections-table",
      "type": "table",
      "headers": ["Type", "Equations", "Known Condition/s (C)", "Internal Reaction/s"],
      "rows": [
        [
          {
            "text": "Internal Hinge",
            "diagram": {
              "svg": "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 120 28'>...</svg>",
              "alt": "Internal hinge schematic showing two horizontal members joined by a circular pin"
            }
          },
          {
            "lines": [
              "\\\\(\\\\Sigma F_x \\\\neq 0\\\\)",
              "\\\\(\\\\Sigma F_y \\\\neq 0\\\\)",
              "\\\\(\\\\Sigma M = 0\\\\)"
            ]
          },
          "1",
          "2"
        ]
      ]
    }
  ],
  "questionGroups": [
    {
      "id": "problem-6",
      "label": "Problem 6",
      "answerSource": "Printed Answer Key (page 4, Im9.jpg)",
      "stem": "Shared problem statement, scenario, and given parameters (state any assumed defaults here when computed)...",
      "diagram": {
        "svg": "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 360 190' class='w-full max-w-sm h-auto'>...</svg>",
        "alt": "Cross section of 300 mm by 500 mm RC beam with 40 mm cover, 12 mm stirrup, and 20 mm main bars giving d = 438 mm",
        "caption": "Problem 6 cross-section showing cover, stirrup, and effective depth d = 438 mm."
      },
      "image": { "url": "https://...", "alt": "...", "caption": "..." },
      "table": { "headers": ["..."], "rows": [["..."]] },
      "questionIds": ["problem-6-01", "problem-6-02"]
    }
  ],
  "questions": [
    {
      "id": "beam-shear-01",
      "type": "mcq",
      "prompt": "Standalone question text...",
      "choices": ["Option A text", "Option B text"],
      "answerKey": "A",
      "explanation": "Step-by-step derivation..."
    },
    {
      "id": "problem-6-01",
      "groupId": "problem-6",
      "order": 1,
      "type": "mcq",
      "prompt": "Sub-question text only (do not repeat the shared stem)...",
      "choices": ["528.00", "360.00", "396.00", "270.00"],
      "answerKey": "B",
      "explanation": "Step-by-step derivation..."
    },
    {
      "id": "problem-6-02",
      "groupId": "problem-6",
      "order": 2,
      "type": "numerical",
      "prompt": "Sub-question text requiring a numerical answer...",
      "answerKey": "200 mm",
      "accepted": [200, 204, 204.98],
      "tol": 0.5,
      "explanation": "Step-by-step derivation..."
    }
  ],
  "flashcards": [
    { "id": "fc-01", "front": "Focused recall question...", "back": "Concise answer..." }
  ]
}

Supported block types and fields:
- heading: level (1-6), text
- paragraph: text
- list: ordered (boolean), items (array of strings)
- table: headers (array of strings), rows (array of arrays of cells, where each cell is either a plain string OR a structured cell object — see "Preserving tables and embedded images" below)
- math: latex (string), display (boolean)
- image: url (HTTPS URL), alt (string), caption (optional string)
- callout: tone (string), text
- code: language (string), text
- video: url (HTTPS URL), title (optional string)
- columns: columns (array of strings)
- diagram: svg (string), alt (string), caption (optional string)

Top-level metadata:
- Populate "metadata" accurately to match the generated output:
  - source: filename or title of the input material
  - codeBasis: array of referenced codes/standards (use [] if none apply)
  - warningStatus: "all_resolved" when "warnings" is [], otherwise "has_warnings"
  - totalGroups: exact length of "questionGroups"
  - totalQuestions: exact length of "questions"
  - answerKeyProvenance: short audit note stating where keys came from (e.g., printed table, rotated embedded image scan name/page, or computed assumptions)

Preserving tables and embedded images (table cells, standalone figures & problem diagrams):
- Keep every source table as a "table" block (or "questionGroups[].table" when shared by a grouped problem). Do NOT flatten tables into paragraphs/lists, split a single table into unrelated blocks, or rasterize an entire table into one big SVG.
- Preserve exact table structure: column count, column order, header text (including parenthetical symbols such as "(C)" and slash forms such as "Condition/s"), row count, and row order. Do not merge, drop, reorder, or summarize rows.
- Each cell inside "rows" may be:
  - A plain string: for simple single-line text, numbers, or inline LaTeX (e.g., "1", "2").
  - A structured cell object (omit unused optional fields):
    - text (optional string): cell text/label (inline LaTeX allowed with \\(...\\))
    - lines (optional array of strings): stacked multi-line entries or equations in exact top-to-bottom order (e.g., ["\\\\(\\\\Sigma F_x \\\\neq 0\\\\)", "\\\\(\\\\Sigma F_y \\\\neq 0\\\\)", "\\\\(\\\\Sigma M = 0\\\\)"]). Do not collapse separate lines into one unreadable run-on string.
    - diagram (optional object): { "svg", "alt", "caption" (optional) } for a small schematic, connection symbol, cross-section, or mini-figure embedded inside that specific table cell. Keep it inside its cell object—never pull it out into a separate block where row association is lost.
    - image (optional object): { "url" (HTTPS URL), "alt", "caption" (optional) } when an HTTPS URL is already supplied for an image inside that cell.
- Verify every mathematical operator and subscript inside table cells character-by-character—especially distinguishing "=" vs "\\neq", signs, subscripts (e.g., F_x vs F_y), and Greek/summation symbols (e.g., \\Sigma, \\phi, \\lambda).
- For standalone technical figures, schematics, flowcharts, design regime summaries, free-body diagrams, cross-sections, charts, or support/connection drawings in the lesson content, emit them as clean, self-contained inline "diagram" blocks (or "image" blocks if an HTTPS URL is provided). Never drop a figure or replace it with a text-only description.
- ALWAYS generate an inline SVG "diagram" for EVERY problem group in "questionGroups", even if the source PDF does not include a drawing for that problem. Reconstruct the problem geometry accurately from its given values (e.g., beam elevations with span, loads, supports, clear span Ln, and critical section at d; or RC cross-sections with b, h, d, cover, bar count/diameter, and stirrup leg count/spacing). If a problem is purely conceptual/non-geometric, create a clean schematic diagram summarizing its key parameters, conditions, or flow.
- When generating inline SVGs (for standalone "diagram" blocks, "questionGroups[].diagram", or table-cell "diagram" objects):
  - Include an explicit "viewBox" and "xmlns='http://www.w3.org/2000/svg'" (and responsive sizing classes such as "class='w-full max-w-lg h-auto'" for elevations, "class='w-full max-w-sm h-auto'" for cross-sections, or "class='w-full h-auto'" for wide diagrams).
  - Use simple, accurate geometric primitives (<line>, <rect>, <circle>, <path>, <polygon>, <text>) with clear stroke widths, subtle slate/teal/red/emerald engineering colors, dimension lines, arrows, and readable labels/units.
  - Use single quotes inside SVG attributes to keep JSON escaping clean and valid.
  - Keep cell-embedded SVGs compact and faithful to the source symbol (e.g., hinge pin, stepped roller, rigid L-fixed corner, vertical slider collar).
  - Do not include external URLs, scripts, embedded raster data URIs, watermarks, or scan artifacts in any SVG.
  - Always provide a clear, specific "alt" description and a concise "caption" for each standalone and problem-level visual.
- Inspect ALL embedded images regardless of orientation (including 90-, 180-, or 270-degree rotated scans) before concluding that a source lacks an answer key or diagram. Ignore diagonal watermarks, page noise, branding logos, copyright footers, and cropped edge artifacts (such as partial QR codes).

Grouping multi-part problems (questionGroups):
- Store multi-part practice problems ONCE inside "questionGroups" and "questions" (do NOT duplicate full problem statements inside "blocks"). Reserve "blocks" for instructional theory, code provisions, tables, figures, the "Handout Errata & Clarifications" table, and any transcribed answer-key table.
- When the source groups multiple numbered or lettered sub-questions under one shared problem statement, scenario, or set of given values (e.g., "Problem 6", "Situation 1", "Case Study", or "For items 1-3" followed by 1., 2., 3.), group them using a parent entry in "questionGroups". Leave "questionGroups" as [] if no problems are grouped in the source.
- Each entry in "questionGroups" requires:
  - id: stable slug based on the source label (e.g., "problem-6", "situation-1")
  - label: source heading/identifier (e.g., "Problem 6")
  - answerSource: explicit provenance tag (e.g., "Printed Answer Key (page 4, Im9.jpg)" or "Computed (Standard NSCP Assumptions: phi = 0.75, lambda = 1.0, 2-leg 10 mm stirrups)")
  - stem: the complete shared problem text and given parameters (with equations converted to LaTeX; note any assumed standard defaults or minor omitted wording such as a missing noun)
  - diagram: { "svg", "alt", "caption" } — REQUIRED on every problem group. Always generate a clean, self-contained inline SVG engineering schematic reflecting the exact given dimensions, loads, supports, reinforcement, and critical sections from the stem (never omit "diagram" on a problem group).
  - questionIds: ordered array of the child question IDs emitted in "questions" that belong to this group
- Optional shared-media fields on "questionGroups" (omit any that do not appear in the shared stem):
  - image: { "url", "alt", "caption" } for a shared external HTTPS image
  - table: { "headers", "rows" } for a shared reference table (uses the same rich cell format as "table" blocks)
- Do NOT group unrelated standalone problems that merely fall under a general section heading (such as "Practice Problems" or "Review Exercises"). Group only when sub-questions share a common stem, given values, scenario, or figure.
- For grouped sub-questions in "questions":
  - Include "groupId" matching the parent's id in "questionGroups".
  - Include "order" as the 1-based integer position within the group (matching the source order).
  - Keep "prompt" focused on that specific sub-question; do NOT duplicate the full shared stem into every sub-question's "prompt".
  - If a sub-question depends on a prior sub-question, preserve the wording and sequence faithfully.
- For standalone (ungrouped) questions in "questions", omit "groupId" and "order".

Assessment items:
- questions: include all explicit practice/problem statements from the source. Do not turn ordinary exposition into exam questions. Each question needs a stable id, type ("mcq" or "numerical"), prompt, answerKey, and explanation.
- Keyed problems (including answer keys found inside rotated embedded images):
  - Transcribe the printed answer key into a "table" block in "blocks" (e.g., "Answer Key (Problems 4-7)") and cite the image/page in "metadata.answerKeyProvenance" and "answerSource".
  - Verify calculations mathematically. If the printed key implies standard unstated factors (e.g., normal-weight concrete lambda = 1.0, factored load combination 1.2D + 1.6L, or derived effective depth d), state them explicitly in "answerSource" and "explanation".
  - If a printed MCQ choice reflects a rounded/legacy or non-governing value relative to strict code limits, set "answerKey" to the matching intended option letter and note the strict code limit transparently inside "explanation".
- Unkeyed problems:
  - Do NOT drop unkeyed practice problems when they can be solved using standard governing code or textbook assumptions.
  - Solve them carefully under explicit standard assumptions (e.g., for NSCP reinforced concrete shear: strength reduction factor phi = 0.75, lambda = 1.0 for normal-weight concrete, 2-leg stirrups when legs are unspecified), tag the group with "answerSource": "Computed (<explicit assumptions>)", and list every assumed parameter inside both "stem" and "explanation".
- Qualitative / non-numeric answers:
  - When a source item's answer is qualitative or non-numeric (e.g., "Stirrups are not required", "No suitable bar spacing, increase beam dimension"), convert it to "type": "mcq" using sibling answers from the same problem group (or standard mutually exclusive outcomes) as "choices" so every item remains interactively gradable.
- MCQ formatting and answerKey:
  - For MCQ choices arranged in multiple columns in the source (e.g., A and B in the left column, C and D in the right column), read and emit them in label order (A, B, C, D) as a single flat "choices" array. Do not convert MCQ choices into a "table" or "columns" block. MCQs need at least two non-empty choices.
  - For ALL "mcq" items, always emit "answerKey" as the single uppercase option letter ("A", "B", "C", "D", etc.) matching the choice position in "choices".
- Numerical formatting and tolerance:
  - For "numerical" items, emit "answerKey" as the concise formatted value with units (e.g., "300.00 kN", "95.45 mm^2").
  - Include "accepted" (array of valid equivalent numeric/rounded values, e.g., [200, 204, 204.98]) and "tol" (positive numeric tolerance, e.g., 0.5) to support accurate auto-grading.
- flashcards: create 3-10 concise atomic recall cards from source-supported definitions, principles, formulas, symbol meanings, units, distinctions, table relationships, and key errata clarifications (e.g., corrected code typos), even when the source does not already format them as cards. Each card needs a stable id (e.g., "fc-01"), a focused question in "front", and a concise answer in "back".
- Imported items inherit this Lesson's Subject and free-preview setting.

Handling source typos, errata, and warnings:
- Correct clear typographical errors, OCR artifacts, and duplicate or misnumbered code sections inline inside "blocks" (using standard governing editions when applicable), and document every fix in a dedicated "Handout Errata & Clarifications" "table" block with columns: ["Provision / Item", "Source PDF Printing", "Resolved / Standard Value"].
- Never invent citations, references, or non-standard missing problem parameters.
- Reserve top-level "warnings" ONLY for genuinely unresolvable ambiguities, illegible/corrupted passages, or contradictions that cannot be reliably resolved or verified with explicit assumptions. When all source issues are verified, explicitly assumed, or documented in the Errata table and "answerSource" fields, output "warnings": [] and "metadata.warningStatus": "all_resolved". Do NOT fabricate missing facts just to leave "warnings" empty.

Rules:
1. Preserve the lesson's meaning, reading order, table layouts, embedded visuals, and parent-to-sub-question grouping structure (storing grouped problems once in "questionGroups"/"questions" rather than duplicating them in "blocks").
2. The input may be source notes, a PDF, or an existing Embedded Lesson Document JSON. If it is JSON, preserve its title, metadata, supported blocks (including structured table cell objects and inline SVGs), and any existing "questionGroups" (plus "groupId"/"order" links), and add/normalize the structured assessment arrays and missing problem diagrams without losing lesson content.
3. Use stable IDs such as "section-1", "beam-equation", "fig-shear-regimes-svg", "internal-connections-table", "table-handout-errata", or "fc-01". For grouped problems, use hierarchical IDs such as "problem-6" for the group and "problem-6-01", "problem-6-02", "problem-6-03" for its sub-questions.
4. Convert equations and math symbols to LaTeX strings inside blocks, "table" headers/cells/"lines", "questionGroups[].stem", "prompt", "choices", "explanation", and "flashcards". Inline LaTeX uses \\(...\\) and display LaTeX uses \\[...\\].
5. Keep tables structured as "table" blocks with exact headers, row order, and cell contents. Use plain strings for simple cells and structured cell objects for cells containing stacked lines/equations, inline SVG diagrams, or HTTPS images.
6. Convert unsupported layouts into the nearest supported block.
7. Do not invent facts, references, or citations. Any assumed default needed to solve an unkeyed problem must be a standard code/textbook convention and must be explicitly labeled in "answerSource", "stem", and "explanation".
8. For external images/videos, require HTTPS URLs. For technical diagrams, schematics, cross-sections, flowcharts, support/connection symbols, or charts—and for EVERY problem group in "questionGroups"—generate clean, self-contained inline SVG strings inside a "diagram" block, "questionGroups[].diagram", or a table cell's "diagram" field with accurate labels, units, and dimensions matching the text.
9. Inspect rotated embedded images carefully for answer keys or diagrams; ignore watermarks, logos, copyright footers, and scan noise.
10. Never use "diagramId" or reference an SVG from outside the JSON. Every technical diagram—whether standalone, on a problem group, or inside a table cell—must include its complete inline "svg" string.
11. Cross-check "metadata.totalGroups" against "questionGroups.length", "metadata.totalQuestions" against "questions.length", confirm EVERY entry in "questionGroups" has a valid non-empty "diagram.svg", and ensure every ID in "questionGroups[].questionIds" exists in "questions" with a matching "groupId".
12. Ensure the final response is strictly valid, parseable JSON with properly escaped backslashes and quotes.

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
