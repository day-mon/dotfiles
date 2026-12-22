---
paths:
  - "**/*.test.tsx"
  - "**/*.spec.tsx"
---

For React tests, assert what users can see or do. Prefer accessible role and
name queries over selectors tied to the component's markup. When a test needs
an API response, mock the network with MSW rather than mocking the hook.
