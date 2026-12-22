---
paths:
  - "**/*.{js,jsx,mjs,cjs,ts,tsx,mts,cts}"
when:
  syntax:
    - serialized-data-match
    - schema-regex
    - dynamic-regex
    - manual-tokenization
    - rendered-text-match
---

Does this require regex? Check for structured data, schema validators, SDK methods, or a better input format. Follow "Before using regex" in `coding-standards`.
