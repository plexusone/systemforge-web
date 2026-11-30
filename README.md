# SystemForge Web

React framework for building multi-tenant SaaS applications with SystemForge.

## Packages

Alphabetical; see [Packages](docs/packages/index.md) for how they depend on each other.

| Package                    | Description                          | npm                                                                                                                     |
| -------------------------- | ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| `@plexusone/analytics`     | Cookieless page-view counting        | [![npm](https://img.shields.io/npm/v/@plexusone/analytics)](https://www.npmjs.com/package/@plexusone/analytics)         |
| `@plexusone/api-client`    | HTTP client                          | [![npm](https://img.shields.io/npm/v/@plexusone/api-client)](https://www.npmjs.com/package/@plexusone/api-client)       |
| `@plexusone/auth`          | Authentication primitives            | [![npm](https://img.shields.io/npm/v/@plexusone/auth)](https://www.npmjs.com/package/@plexusone/auth)                   |
| `@plexusone/chat`          | Chat components                      | [![npm](https://img.shields.io/npm/v/@plexusone/chat)](https://www.npmjs.com/package/@plexusone/chat)                   |
| `@plexusone/console`       | Organization connections and billing | [![npm](https://img.shields.io/npm/v/@plexusone/console)](https://www.npmjs.com/package/@plexusone/console)             |
| `@plexusone/design-tokens` | Design system tokens                 | [![npm](https://img.shields.io/npm/v/@plexusone/design-tokens)](https://www.npmjs.com/package/@plexusone/design-tokens) |
| `@plexusone/host`          | App and shell contracts, createHost  | [![npm](https://img.shields.io/npm/v/@plexusone/host)](https://www.npmjs.com/package/@plexusone/host)                   |
| `@plexusone/invites`       | Invite-gated sign-up pages           | [![npm](https://img.shields.io/npm/v/@plexusone/invites)](https://www.npmjs.com/package/@plexusone/invites)             |
| `@plexusone/login-card`    | Login cards and the camera scanner   | [![npm](https://img.shields.io/npm/v/@plexusone/login-card)](https://www.npmjs.com/package/@plexusone/login-card)       |
| `@plexusone/pages`         | Pre-built pages                      | [![npm](https://img.shields.io/npm/v/@plexusone/pages)](https://www.npmjs.com/package/@plexusone/pages)                 |
| `@plexusone/shell`         | Application shell                    | [![npm](https://img.shields.io/npm/v/@plexusone/shell)](https://www.npmjs.com/package/@plexusone/shell)                 |
| `@plexusone/speech`        | Browser speech in and out            | [![npm](https://img.shields.io/npm/v/@plexusone/speech)](https://www.npmjs.com/package/@plexusone/speech)               |
| `@plexusone/telemetry`     | Event instrumentation                | [![npm](https://img.shields.io/npm/v/@plexusone/telemetry)](https://www.npmjs.com/package/@plexusone/telemetry)         |
| `@plexusone/tenant`        | Multi-tenant context                 | [![npm](https://img.shields.io/npm/v/@plexusone/tenant)](https://www.npmjs.com/package/@plexusone/tenant)               |
| `@plexusone/ui`            | UI components                        | [![npm](https://img.shields.io/npm/v/@plexusone/ui)](https://www.npmjs.com/package/@plexusone/ui)                       |

## Quick Start

```bash
# Install packages
pnpm add @plexusone/shell @plexusone/auth @plexusone/tenant

# Wrap your app
import { AuthProvider } from '@plexusone/auth';
import { TenantProvider } from '@plexusone/tenant';
import { AppShell } from '@plexusone/shell';

function App() {
  return (
    <AuthProvider>
      <TenantProvider>
        <AppShell>
          <YourApp />
        </AppShell>
      </TenantProvider>
    </AuthProvider>
  );
}
```

## Invite-gated sign-up

`@plexusone/invites` adds the pages for launching invite-only with
SystemForge: operators issue invite codes and email invites and work through
the waitlist, and members invite people from their allowance.

```tsx
import { createInvitesApi, InviteAdminPage, InvitePeoplePage } from '@plexusone/invites';

const invites = createInvitesApi('/invites/api');

<Route path="/invite" element={<InvitePeoplePage api={invites} />} />
<Route path="/admin/invites" element={<InviteAdminPage api={invites} />} />
```

See [Adding invite pages](docs/guides/invite-gated-signup.md).

## Telemetry with ProductGraph

Track user behavior, journeys, and performance with ProductGraph integration:

```typescript
import { TelemetryProvider, ProductGraphAdapter, usePageView, useJourneyStep } from '@plexusone/telemetry';

const adapter = new ProductGraphAdapter({
  projectId: 'my-project',
  endpoint: 'https://api.productgraph.io/v1/events',
});

function App() {
  return (
    <TelemetryProvider config={{ adapters: [adapter] }}>
      <Router />
    </TelemetryProvider>
  );
}

function CheckoutPage() {
  usePageView('/checkout');
  const { enterStep, completeStep } = useJourneyStep('payment', 'Enter Payment');

  useEffect(() => {
    enterStep();
    return () => completeStep();
  }, []);

  return <PaymentForm />;
}
```

## Documentation

- [API Documentation](https://plexusone.github.io/systemforge-web/)
- [ProductGraph Integration](docs/specs/initiatives/invention/productgraph/TRD.md)
- [Changelog](CHANGELOG.md)

## Development

Building this repository needs Node.js 24.15 or later (CI runs 24 and 26) and
pnpm 9.

```bash
# Install dependencies
pnpm install

# Build all packages
pnpm build

# Run development mode
pnpm dev

# Run tests
pnpm test

# Lint
pnpm lint
```

## License

MIT
