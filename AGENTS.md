# Working on this repository

`@flashapi/client`: the TypeScript client of any FlashAPI server (`spring-flashapi`, `flashapi` in Python). No runtime dependency.

## Commands

```bash
npm ci
npm run lint     # type check, including test-types/
npm test         # a few seconds
npm run build
```

## Where things are

| Path | What |
|------|------|
| `src/client.ts`, `src/resource.ts` | `FlashClient` and the operations of one entity |
| `src/http.ts`, `src/retry.ts` | Requests, retries, errors |
| `src/cli/` | `flashapi-types`, for Node only: nothing in the client may import it |
| `src/ui/*-controller.ts`, `src/ui/panels.ts` | The state and the actions of each component, without any framework |
| `src/ui/views/` | What the components show, written once for React and Vue |
| `src/ui/react/`, `src/ui/vue/` | The adapters: hooks, and the props of the components |
| `src/ui/components.test.ts` | Each component, tested in React and in Vue against `testing.ts`, a server in memory |
| `scripts/finish-build.mjs` | Copies the styles and the types, and fails if a file named in `package.json` is missing |
| `src/contract/cases.json` | The cases shared with the servers |
| `test-types/usage.ts` | What must and must not compile |

## Rules

- The core (`dist/index.js`) stays under 10 KB gzipped, without dependency, and runs in browsers: CI checks the size.
- A POST is never sent twice without an idempotency key.
- A new option of a request is checked against a real server, not only a mock: a wrong parameter name passed the tests of 2.0.0.
- `entity<Product>('products')` without generated types keeps working.
- A component works the same in React and Vue: change the view, never one of the two.
- The components have no style dependency: `src/ui/styles.css` takes every color, radius and font from its variables at the top. Look at a change in light, dark, on a phone and in French.
- Every word a component shows is in `src/ui/messages.ts`, in English and French.
- `cases.json` is the same file in the three repositories: change it everywhere or nowhere.
- Commits follow Conventional Commits, the changelog and the versions are written by release-please. Do not edit them.
- Documentation is plain English, without em dashes.
