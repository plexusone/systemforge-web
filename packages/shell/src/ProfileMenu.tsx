import { type ReactNode } from 'react';
import {
  membershipFor,
  navigateTo,
  organizationLabel,
  safeName,
  useSessionOptional,
} from '@plexusone/auth';
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  cn,
} from '@plexusone/ui';
import type { UserAction } from './types';

/** Props for {@link ProfileMenu}. */
export interface ProfileMenuProps {
  /** This application's ID, to show the role held in it. */
  appId?: string;
  /** The current organization's ID. */
  organizationId?: string;
  /** The application's own entries, shown above sign-out. Default: none. */
  items?: UserAction[];
  /**
   * Where the shared Settings pages are: the organization's members,
   * connections, plan and billing, and the person's account. Default: the
   * app catalog's `console` entry, at the current organization. `null` leaves
   * the entry out.
   */
  settingsHref?: string | null;
  /** Navigation for entries with an href, for SPA routing. */
  onNavigate?: (href: string) => void;
  /** Called when signing out fails. Default: logged to the console. */
  onSignOutError?: (err: unknown) => void;
}

/** The app catalog's ID for the shared Settings pages, SystemAuth's console. */
export const SETTINGS_APP_ID = 'console';

/**
 * The shared Settings pages for an organization, from the app catalog's
 * `console` entry; undefined when the catalog does not list it.
 */
export function catalogSettingsHref(
  apps: ReadonlyArray<{ id: string; url: string }>,
  organizationId?: string
): string | undefined {
  const entry = apps.find((a) => a.id === SETTINGS_APP_ID);
  if (!entry) return undefined;
  const base = entry.url.replace(/\/+$/, '');
  return organizationId ? `${base}/orgs/${encodeURIComponent(organizationId)}` : base || '/';
}

/**
 * Whether href is on another origin, such as the Settings pages on the
 * SystemAuth host. Client-side routing cannot reach it, so the menu loads it.
 */
function otherOrigin(href: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return new URL(href, window.location.href).origin !== window.location.origin;
  } catch {
    // Not a URL the browser can resolve: leave it to the application's navigation.
    return false;
  }
}

/** One or two initials from a name or email, for an avatar without an image. */
export function initials(nameOrEmail: string | undefined): string {
  const s = (nameOrEmail ?? '').trim();
  if (!s) return '?';
  const words = s.split(/[\s@._-]+/).filter(Boolean);
  const letters = words.length > 1 ? words[0][0] + words[1][0] : s[0];
  return letters.toUpperCase();
}

/**
 * ProfileMenu shows who is signed in, the current organization and the role
 * held in this application, Settings, the application's own entries, and
 * sign out. Settings links to the shared pages for the organization and the
 * account (SystemAuth's console); an application names its own options page
 * after what it holds, so that there is one Settings. It
 * reads the session from SessionProvider and renders nothing without a
 * signed-in session.
 *
 * @example
 * ```tsx
 * <ProfileMenu appId="reports" organizationId={orgId} items={[{ id: 'keys', label: 'API keys', href: '/keys' }]} />
 * ```
 */
export function ProfileMenu({
  appId,
  organizationId,
  items = [],
  settingsHref,
  onNavigate,
  onSignOutError = (err) => console.error('signing out failed', err),
}: ProfileMenuProps): ReactNode {
  const ctx = useSessionOptional();
  const user = ctx?.session.user;
  if (!ctx || ctx.status !== 'authenticated' || !user) {
    return null;
  }

  // A name that is an email address is no name: the address is shown only as
  // an address, never in the name's place.
  const name = safeName(user.name);
  const heading = name ?? 'Signed in';
  // The trigger says which account this is, to its own owner.
  const who = name || user.email || 'Signed in';
  const membership = membershipFor(ctx.session, organizationId);
  const role = membership
    ? (appId && membership.applications[appId]) || membership.role
    : undefined;

  const settings =
    settingsHref === undefined
      ? appId === SETTINGS_APP_ID
        ? undefined
        : catalogSettingsHref(ctx.session.apps, organizationId)
      : (settingsHref ?? undefined);
  const entries: UserAction[] = settings
    ? [{ id: 'settings', label: 'Settings', href: settings }, ...items]
    : items;

  const run = (item: UserAction) => {
    if (item.onClick) {
      item.onClick();
    } else if (item.href) {
      if (onNavigate && !otherOrigin(item.href)) onNavigate(item.href);
      else navigateTo(item.href);
    }
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`Account: ${who}`}
          title={`Signed in as ${who}`}
          className="flex items-center p-1 bg-transparent border-none rounded-full cursor-pointer hover:bg-accent"
        >
          <Avatar className="h-8 w-8">
            {user.avatarUrl ? <AvatarImage src={user.avatarUrl} alt="" /> : null}
            <AvatarFallback className="bg-primary/10 text-primary text-xs font-medium">
              {initials(name || user.email)}
            </AvatarFallback>
          </Avatar>
        </button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel className="font-normal">
          <div className="flex flex-col gap-1">
            <p className="text-sm font-medium leading-none">{heading}</p>
            {user.email && user.email !== heading && (
              <p className="text-xs leading-none text-muted-foreground">{user.email}</p>
            )}
          </div>
        </DropdownMenuLabel>

        {membership && (
          <>
            <DropdownMenuSeparator />
            <dl className="px-2 py-1.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
              <dt className="text-muted-foreground">Organization</dt>
              <dd className="truncate">{organizationLabel(membership)}</dd>
              {role && (
                <>
                  <dt className="text-muted-foreground">Role</dt>
                  <dd>{role}</dd>
                </>
              )}
            </dl>
          </>
        )}

        <DropdownMenuSeparator />
        {entries.length > 0 && (
          <>
            <DropdownMenuGroup>
              {entries.map((item) => (
                <DropdownMenuItem
                  key={item.id}
                  onSelect={() => run(item)}
                  className={cn(
                    'cursor-pointer',
                    item.destructive && 'text-destructive focus:text-destructive'
                  )}
                >
                  {item.icon && <span className="mr-2 text-muted-foreground">{item.icon}</span>}
                  {item.label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
          </>
        )}
        <DropdownMenuItem
          onSelect={() => {
            ctx.signOut().catch(onSignOutError);
          }}
          className="cursor-pointer text-destructive focus:text-destructive"
        >
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
