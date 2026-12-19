import { Link } from 'react-router-dom';
import { AppShell } from '../components/layout/AppShell';
import { Badge } from '../components/ui/Badge';
import { buttonStyles } from '../components/ui/Button';
import { ArrowRightIcon, PackageIcon, ShieldIcon, TruckIcon, UsersIcon } from '../components/ui/Icons';
import { cn } from '../lib/cn';

const ROLES = [
  {
    key: 'donor',
    eyebrow: 'Donor',
    title: 'List and manage donations',
    body: 'Add blankets, jackets, sweaters and winter kits. Track available, reserved and delivered stock at every collection point.',
    to: '/app/donations',
    live: true,
    cta: 'Open donor inventory',
    icon: <PackageIcon className="h-6 w-6" />,
    tile: 'bg-forest-800 text-ivory-50',
  },
  {
    key: 'shelter',
    eyebrow: 'Shelter',
    title: 'Request winter essentials',
    body: 'Ask for specific items with a priority and a location. Follow every request from pending to fulfilled.',
    live: true,
    to: '/app/requests',
    cta: 'Open shelter requests',
    icon: <ShieldIcon className="h-6 w-6" />,
    tile: 'bg-ember-100 text-ember-700',
  },
  {
    key: 'volunteer',
    eyebrow: 'Volunteer',
    title: 'Claim and deliver routes',
    body: 'See available deliveries with pickup and destination. Claim one safely, then update it until it is delivered.',
    live: true,
    to: '/app/deliveries',
    cta: 'Open volunteer deliveries',
    icon: <TruckIcon className="h-6 w-6" />,
    tile: 'bg-wheat-100 text-wheat-700',
  },
  {
    key: 'admin',
    eyebrow: 'Admin',
    title: 'Coordinate the whole network',
    body: 'Monitor inventory, approve requests, create deliveries and read the numbers that show what moved.',
    live: false,
    to: null,
    cta: 'Admin dashboard — next build step',
    icon: <UsersIcon className="h-6 w-6" />,
    tile: 'bg-forest-100 text-forest-800',
  },
];

export default function AppHome() {
  return (
    <AppShell>
      <div className="max-w-3xl">
        <Badge tone="ember">Demo mode</Badge>
        <h1 className="mt-4 font-display text-4xl leading-[1.05] font-semibold tracking-[-0.02em] text-forest-950 sm:text-5xl">
          Choose your seat at the table.
        </h1>
        <p className="mt-4 text-[1.02rem] leading-relaxed text-ink-soft">
          BlanketRun has four roles. Each one sees the same donations, shelter requests and
          deliveries from its own side. Pick a role to open its workspace.
        </p>
      </div>

      <div className="mt-10 grid gap-5 sm:grid-cols-2">
        {ROLES.map((role) => (
          <article
            key={role.key}
            className="flex h-full flex-col rounded-[28px] border border-line bg-ivory-50 p-6 shadow-card sm:p-7"
          >
            <div className="flex items-start justify-between gap-3">
              <span className={cn('grid h-12 w-12 place-items-center rounded-2xl', role.tile)}>
                {role.icon}
              </span>
              {role.live ? <Badge tone="forest">Live now</Badge> : <Badge tone="neutral">Next build step</Badge>}
            </div>

            <p className="mt-5 text-[11px] font-semibold tracking-[0.16em] text-ember-700 uppercase">
              {role.eyebrow}
            </p>
            <h2 className="mt-1.5 font-display text-2xl leading-tight font-semibold tracking-tight text-forest-950">
              {role.title}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-soft">{role.body}</p>

            <div className="mt-6 flex flex-1 items-end">
              {role.live && role.to ? (
                <Link to={role.to} className={buttonStyles({ size: 'md' })}>
                  {role.cta} <ArrowRightIcon className="h-4 w-4" />
                </Link>
              ) : (
                <span className="inline-flex items-center rounded-full border border-dashed border-forest-800/20 px-4 py-2 text-[13px] font-medium text-ink-soft">
                  {role.cta}
                </span>
              )}
            </div>
          </article>
        ))}
      </div>

      <div className="mt-8 max-w-3xl rounded-2xl border border-line bg-ivory-50/70 px-5 py-4 text-sm leading-relaxed text-ink-soft">
        <strong className="font-semibold text-charcoal">About this demo:</strong> there is no sign-in
        yet, so every role screen is open. The admin dashboard and impact page arrive in the next
        build step. Sign-in with Amazon Cognito is planned last, and only if it can be done
        reliably.
      </div>
    </AppShell>
  );
}
