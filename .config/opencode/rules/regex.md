---
paths:
  - "**/*.{js,jsx,mjs,cjs,ts,tsx,mts,cts,py}"
when:
  syntax:
    - language: python
      imports: [re, json]
      patterns:
        - 're.search($PATTERN, $TEXT)'
        - 're.findall($PATTERN, $TEXT)'
      resolves:
        TEXT: 'json.dumps($DATA)'
    - serialized-data-match
    - schema-regex
    - dynamic-regex
    - manual-tokenization
    - rendered-text-match
---

Does this require regex? Check for structured data, schema validators, SDK methods, or a better input format. Follow "Before using regex" in `coding-standards`.
