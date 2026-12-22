---
paths:
  - "**/*.{ts,tsx,mts,cts,py}"
when:
  syntax:
    - language: typescript
      patterns: ['$VALUE.$PROPERTY', '$VALUE?.$PROPERTY']
      has:
        field: object
        any:
          - kind: call_expression
          - kind: new_expression
          - pattern: '($FN($$$))'
          - pattern: '(new $CLASS($$$))'
          - pattern: '(await $FN($$$))'
          - pattern: '(await $FN<$$$>($$$))'
          - pattern: '$FN($$$)!'
      not:
        inside: { kind: call_expression, field: function }

    - language: python
      patterns: ['$VALUE.$PROPERTY']
      has:
        field: object
        any:
          - kind: call
          - pattern: '($FN($$$))'
          - pattern: '(await $FN($$$))'
      not:
        inside: { kind: call, field: function }
---

Assign function and constructor results to a descriptively named variable before accessing their properties. Method chaining is fine.
