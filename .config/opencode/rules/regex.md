---
paths:
  - "**/*.{js,jsx,mjs,cjs,ts,tsx,mts,cts,py}"
when:
  syntax:
    - language: python
      imports: [re, json]
      strictness: relaxed
      patterns:
        - 're.search($PATTERN, $TEXT, $$$FLAGS)'
        - 're.findall($PATTERN, $TEXT, $$$FLAGS)'
      ignoreEdits: [FLAGS, OPTIONS]
      resolves:
        TEXT:
          strictness: relaxed
          patterns: ['json.dumps($DATA, $$$OPTIONS)']

    # Schema validation
    - language: [javascript, typescript]
      strictness: relaxed
      patterns:
        - '$SCHEMA.regex($PATTERN, $$$OPTIONS)'
        - '$SCHEMA?.regex($PATTERN, $$$OPTIONS)'
      ignoreEdits: [OPTIONS]
      resolves:
        SCHEMA: { from: [zod, zod/v3, zod/v4] }
        PATTERN: &regex
          - kind: regex
          - patterns: ['RegExp($$$)', 'RegExp?.($$$)', 'new RegExp($$$)']
            globals: [RegExp]

    # Constructing a pattern from a runtime value
    - language: [javascript, typescript]
      strictness: relaxed
      patterns:
        - 'RegExp($INPUT, $$$FLAGS)'
        - 'RegExp?.($INPUT, $$$FLAGS)'
        - 'new RegExp($INPUT, $$$FLAGS)'
      globals: [RegExp]
      ignoreEdits: [FLAGS]
      resolves:
        INPUT: { literal: false }

    # Splitting text into tokens
    - language: [javascript, typescript]
      patterns:
        - '$PARTS.map($$$CALLBACK)'
        - '$PARTS?.map($$$CALLBACK)'
        - '$PARTS.filter($$$CALLBACK)'
        - '$PARTS?.filter($$$CALLBACK)'
      ignoreEdits: [CALLBACK, TEXT, LIMIT]
      resolves:
        PARTS:
          strictness: relaxed
          patterns:
            - '$TEXT.split($PATTERN, $$$LIMIT)'
            - '$TEXT?.split($PATTERN, $$$LIMIT)'
          resolves:
            PATTERN: *regex

    # Rewriting rendered text
    - language: [javascript, typescript]
      strictness: relaxed
      patterns:
        - '$TEXT.replace($PATTERN, $$$REPLACEMENT)'
        - '$TEXT?.replace($PATTERN, $$$REPLACEMENT)'
        - '$TEXT.replaceAll($PATTERN, $$$REPLACEMENT)'
        - '$TEXT?.replaceAll($PATTERN, $$$REPLACEMENT)'
      ignoreEdits: [REPLACEMENT]
      resolves:
        TEXT:
          names: [prompt, systemPrompt, rendered, renderedText, html, markdown,
                  buildPrompt, buildSystemPrompt, render, renderToString]
        PATTERN: *regex
---

Does this require regex? Check for structured data, schema validators, SDK methods, or a better input format. Follow "Before using regex" in `coding-standards`.
