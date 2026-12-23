# Ship It Shop — Vercel Agent Foundations Certification

A Next.js store with two separate AI agents, built for the Vercel Agent Foundations Certification. The storefront is **Ship It Shop**; its backend is the Vercel Swag Store API.

- **Shopping agent** (robot icon in the header): finds products, shows them as cards, and files returns.
- **Store admin agent** (`/admin`): answers questions about tickets, returns, stock and sales. It calculates in Vercel Sandbox and remembers what employees tell it. Store data is read-only.

## Tech stack

- **Next.js 16** (App Router) with **React 19**
- **TypeScript** (`strict`), `@/*` path alias → project root
- **Tailwind CSS v4** + **shadcn/ui** (new-york style); `lucide-react` icons
- **AI SDK 7** (`ai`, `@ai-sdk/react`, `@ai-sdk/workflow`), **Vercel Workflows** (`workflow`), and **Vercel Sandbox** (`@vercel/sandbox`) pre-installed for the workshop chapters
- **pnpm >= 11** (see `package.json` and `pnpm-lock.yaml`)

## Getting started

You need Node.js 22+, [pnpm](https://pnpm.io) 11+, the [Vercel CLI](https://vercel.com/docs/cli), and a Vercel project with AI Gateway credit.

```bash
pnpm install
vercel link                    # choose the team and project of this deployment
vercel env pull .env.local     # store API values and a Vercel token
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000), and [http://localhost:3000/admin](http://localhost:3000/admin) for the admin agent.

The pulled token is used for AI Gateway and Sandbox and is valid for 12 hours. If the agents stop answering locally, run `vercel env pull .env.local` again.

## Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `BYPASS_SECRET` | Yes | Vercel deployment-protection bypass secret. Sent as the `x-vercel-protection-bypass` header (and query param) on every Swag Store API call. Server-only — never give it a `NEXT_PUBLIC_` prefix. |
| `API_BASE_URL` | No | Override the backend API base URL. Defaults to `https://vercel-agentic-swag-store-api.vercel.app/api`. |
| `VERCEL_OIDC_TOKEN` | Local only | Written by `vercel env pull`. Signs in to AI Gateway and Sandbox. On Vercel this happens automatically. |
| `AI_GATEWAY_API_KEY` | No | Alternative to the token above for model calls. Sandbox still needs the token. |
| `NEXT_PUBLIC_SITE_URL` | No | Public site URL used for metadata. Defaults to `http://localhost:3000`. |

`.env.local` is gitignored; `.env.example` is the redacted template.

## Scripts

| Command | Description |
| --- | --- |
| `pnpm dev` | Start the dev server on http://localhost:3000 |
| `pnpm build` | Production build |
| `pnpm start` | Serve the production build |

There is no test framework configured. `pnpm exec tsc --noEmit` checks the types.

## Project structure

```
app/
  (store)/                 # storefront route group
    page.tsx               # / — home (force-static, revalidate 60)
    search/                # /search — dynamic, reads ?q & ?category
    products/[param]/      # /products/:idOrSlug — SSG product detail
  admin/                   # /admin dashboard + /admin/login (demo auth)
  api/
    chat/                  # shopping chat: start, reconnect, stop
    admin/chat/            # admin chat: the same, signed-in employees only
  layout.tsx               # synchronous root layout (keeps routes statically renderable)
lib/
  api.ts                   # typed fetch wrapper for the Swag Store API (server-only)
  types.ts                 # shared API/domain types
  format.ts                # formatPrice() — API prices are integer cents
  cart-token.ts            # httpOnly cart_token cookie helpers
  cart-actions.ts          # 'use server' cart mutations (revalidateTag('cart'))
  admin-auth.ts            # demo admin auth constants
  admin-actions.ts         # 'use server' admin login/logout
  admin-session.ts         # login check for the admin API
  agent.ts                 # models and instructions of both agents
  tools.ts                 # customer-safe tools (catalog, returns)
  admin-tools.ts           # employee-only tools (back office, bash, memory)
  tool-errors.ts           # which failures are retried, which are explained
  sandbox.ts               # the persistent admin sandbox
  chat-api.ts              # shared start / reconnect / stop logic
  workflows/               # shopping chat, admin chat, and return workflows
components/
  cart-*.tsx               # cart provider, button, and sheet (client)
  chat/                    # shared chat panel, reconnect hook, tool components
  agent-chat.tsx, admin-agent-chat.tsx, ai-elements/   # the two chats
  header, footer, product-*, promo-banner, category-showcase, ...
```

## How it works

### Storefront & data layer

`lib/api.ts` is a typed `fetch` wrapper that talks to the live Swag Store API and injects the `BYPASS_SECRET`. It's server-only by convention. Read endpoints use ISR (`next: { revalidate: 300, tags: [...] }`); stock checks and all cart endpoints use `cache: 'no-store'`. Cart mutations run as Server Actions and call `revalidateTag('cart')`.

The cart UUID issued by the API is stored in an `httpOnly` `cart_token` cookie (`lib/cart-token.ts`). `components/cart-provider.tsx` hydrates the cart on the client at mount and uses `useOptimistic` for snappy updates, so the root layout can stay synchronous and routes can render statically.

Render modes: `/` is **static** (`force-static`, `revalidate = 60`), `/products/[param]` is **SSG** (`generateStaticParams` + `generateMetadata`), and `/search` is **dynamic** (it reads `searchParams`).

### Agents

**One turn is one workflow run.** The API route starts a run (`lib/workflows/*-chat-flow.ts`) and streams its output. Model calls and tools are steps: failed ones are retried, finished ones are never repeated.

**Reconnecting.** The browser keeps the run ID in `sessionStorage`. After a refresh or a lost connection it reads the same run again. Each turn also has its own ID, so sending it twice returns the existing run instead of starting a second one.

**Returns.** `returnOrder` checks that the order can be returned, starts `returnFlow` in the background, and confirms at once. Look-up, notification, pre-authorization and filing are separate steps, so retrying the filing does not notify the customer or pre-authorize the refund again. Only one return per order can run at a time. The store API has no idempotency keys, so if its reply to a successful call is lost, that single call can be repeated.

**Errors.** Permanent errors (unknown product, wrong filter) go to the agent, which explains them. Network errors, 429 and 5xx are retried first.

**Separation.** Each workflow builds its own agent with its own tools. A chat route only opens runs of its own workflow, so an admin run cannot be read through the public route.

### Admin agent

`/admin` uses the demo login from `lib/admin-auth.ts`. The admin API checks the same login, because `proxy.ts` only covers pages.

**Computation.** Back-office tools save the complete result as JSON in the sandbox and give the model a short preview. Python reads the file, so the model never retypes or adds up numbers. The sandbox has no internet access and no credentials.

**Memory.** Notes are stored in `memories.md` in the same persistent sandbox. The workflow reads the file before each answer, and the `saveMemory` tool adds to it. All employees share one memory, because the demo has one login.

## Deployment

Deploys to [Vercel](https://vercel.com). In the project's environment variables set `BYPASS_SECRET` (and `AI_GATEWAY_API_KEY` if you are using a provided key instead of Vercel OIDC). `images.remotePatterns` in `next.config.mjs` is whitelisted for the Vercel Blob hosts the API serves product images from — add hostnames there if the API starts returning images from a new domain.
