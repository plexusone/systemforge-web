# Packages Overview

SystemForge Web is a monorepo of focused packages, published to npm under
`@plexusone`. Install only the ones an application needs.

## How they depend on each other

```text
@plexusone/host ───┬──▶ @plexusone/shell
                   └──▶ @plexusone/auth

@plexusone/shell ──┬──▶ @plexusone/auth
                   ├──▶ @plexusone/tenant ──▶ @plexusone/auth
                   └──▶ @plexusone/ui

@plexusone/pages ─────▶ @plexusone/auth

Standalone: @plexusone/analytics, @plexusone/api-client, @plexusone/chat,
            @plexusone/design-tokens, @plexusone/login-card,
            @plexusone/speech, @plexusone/telemetry
```

An arrow is a peer dependency: the application installs both, and they
share one copy. Every package also needs React 19, except
`@plexusone/analytics`, `@plexusone/design-tokens`, the main entry point of `@plexusone/speech`, and
the main and `/scanner` entry points of `@plexusone/login-card`.

## Package summary

| Package                                      | Purpose                            | Key exports                                                                                                                 |
| -------------------------------------------- | ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| [@plexusone/analytics](analytics.md)         | Cookieless page views              | `startAnalytics`                                                                                                            |
| [@plexusone/api-client](api-client.md)       | HTTP client                        | `ApiProvider`, `useApiClient`, `createApiClient`                                                                            |
| [@plexusone/auth](auth.md)                   | Authentication and the BFF session | `SessionProvider`, `useSession`, `AuthProvider`, `ProtectedRoute`                                                           |
| [@plexusone/chat](chat.md)                   | Chat components                    | `ChatProvider`, `ChatWidget`, `ChatEmbed`                                                                                   |
| [@plexusone/console](console.md)             | The organization console           | `consoleApp`, `consoleSessionClient`, `Connections`, `Connect`                                                              |
| [@plexusone/design-tokens](design-tokens.md) | Design system                      | Colors, typography, spacing                                                                                                 |
| [@plexusone/host](host.md)                   | Hosting applications               | `AppModule`, `Shell`, `createHost`, `DevShell`                                                                              |
| [@plexusone/invites](invites.md)             | Invite-gated sign-up pages         | `InviteAdminPage`, `InvitePeoplePage`, `createInvitesApi`                                                                   |
| [@plexusone/login-card](login-card.md)       | Login cards and the camera scanner | `cardSvg`, `downloadCard`; `/react`: `CardSheet`; `/scanner`: `startLoginCodeScanner`; `/scanner/react`: `LoginCodeScanner` |
| [@plexusone/pages](pages.md)                 | Pre-built pages                    | `LoginPage`, `ErrorPage`, `OrganizationSettingsPage`                                                                        |
| [@plexusone/shell](shell.md)                 | Application chrome                 | `AppShell`, `ProductSwitcher`, `OrganizationSwitcher`, `ProfileMenu`                                                        |
| [@plexusone/speech](speech.md)               | Browser speech in and out          | `speak`, `listen`, `getVoices`, `useSpeech`, `useListen`                                                                    |
| [@plexusone/telemetry](telemetry.md)         | Instrumentation                    | `TelemetryProvider`, `ErrorBoundary`                                                                                        |
| [@plexusone/tenant](tenant.md)               | Multi-tenancy                      | `TenantProvider`, `RequireRole`, `useOrganization`                                                                          |
| [@plexusone/ui](ui.md)                       | UI components                      | `Button`, `Card`, `DropdownMenu`, `Tooltip`                                                                                 |

## Choosing packages

**An application on a SystemForge relying party** (the BFF at `/bff`), with
the shared chrome:

```bash
pnpm add @plexusone/shell @plexusone/auth @plexusone/tenant @plexusone/ui
```

**An application exported as a module,** run on its own or hosted by a stack:

```bash
pnpm add @plexusone/host @plexusone/auth @plexusone/shell react-router
```

**Authentication only:**

```bash
pnpm add @plexusone/auth
```

**Components only:**

```bash
pnpm add @plexusone/ui
```
