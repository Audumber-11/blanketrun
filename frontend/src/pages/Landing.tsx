import { Link } from 'react-router-dom';
import { SiteFooter } from '../components/layout/SiteFooter';
import { SiteHeader } from '../components/layout/SiteHeader';
import { buttonStyles } from '../components/ui/Button';
import {
  ArrowRightIcon,
  CheckIcon,
  CloudIcon,
  ShieldIcon,
  TruckIcon,
  UsersIcon,
} from '../components/ui/Icons';
import { HeroVisual } from '../features/landing/HeroVisual';
import { ItemIcon } from '../features/donations/ItemIcon';

/* Illustrative pilot figures. Clearly labelled as sample data on the page. */
const SAMPLE_STATS = [
  { value: '1,840', label: 'winter essentials collected' },
  { value: '612', label: 'items delivered to shelters' },
  { value: '24', label: 'shelters served' },
  { value: '38', label: 'deliveries completed' },
];

const PROBLEMS = [
  {
    n: '01',
    title: 'Warm items sit in the wrong place',
    body: 'A closet full of coats in one neighborhood can be a mile from the shelter that needs them tonight.',
  },
  {
    n: '02',
    title: 'Shelters ask by phone and lose track',
    body: 'Requests live in messages and notebooks. Nobody knows what is promised, what is reserved and what actually arrived.',
  },
  {
    n: '03',
    title: 'Volunteers want to help',
    body: 'Good will is everywhere. A clear pickup, a clear drop-off and a claim that cannot be double-booked are not.',
  },
];

const STEPS = [
  {
    n: '01',
    role: 'Donor',
    title: 'List what you have',
    body: 'Add blankets, jackets, sweaters or winter kits with quantity, condition and a collection point.',
  },
  {
    n: '02',
    role: 'Shelter',
    title: 'Ask for what you need',
    body: 'Shelters post requests with a priority, so everyone works from the same picture of demand.',
  },
  {
    n: '03',
    role: 'Coordinator',
    title: 'Match and approve',
    body: 'Approving a request reserves real stock from active listings. No double promises, no negative counts.',
  },
  {
    n: '04',
    role: 'Volunteer',
    title: 'Claim, carry, deliver',
    body: 'One volunteer claims each route. Every status change moves the numbers from reserved to delivered.',
  },
];

const ROLES = [
  {
    id: 'donors',
    eyebrow: 'For donors',
    title: 'Give the right thing to the right place.',
    body: 'List what you have in under a minute. See where it is needed, what is reserved and what has already arrived.',
    points: [
      'Available, reserved and delivered counts for every listing',
      'Edit quantity, condition or status as plans change',
      'Updates are validated, so stock can never go negative',
    ],
    cta: 'Open the donor workspace',
    to: '/app/donations',
    icon: <ItemIcon type="blanket" className="h-6 w-6" />,
    tile: 'bg-forest-100 text-forest-800',
  },
  {
    id: 'shelters',
    eyebrow: 'For shelters',
    title: 'Ask once. See exactly what is coming.',
    body: 'Post a request with a priority and a location. Watch it move from pending to approved to fulfilled as stock is reserved and delivered.',
    points: [
      'Requests for blankets, jackets, sweaters and winter kits',
      'Clear status: pending, approved, partially fulfilled, fulfilled',
      'No more chasing five phone numbers for one answer',
    ],
    cta: 'Request winter support',
    to: '/app/requests',
    icon: <ShieldIcon className="h-6 w-6" />,
    tile: 'bg-ember-100 text-ember-700',
  },
  {
    id: 'volunteers',
    eyebrow: 'For volunteers',
    title: 'Claim a route in two taps.',
    body: 'See available deliveries with pickup and destination. Claim one, then move it through picked up, in transit and delivered.',
    points: [
      'Only one volunteer can claim a delivery',
      'Duplicate claims are blocked at the database level',
      'Each update tells the shelter and the inventory the truth',
    ],
    cta: 'Claim a delivery route',
    to: '/app/deliveries',
    icon: <TruckIcon className="h-6 w-6" />,
    tile: 'bg-wheat-100 text-wheat-700',
  },
];

export default function Landing() {
  return (
    <div className="min-h-screen overflow-x-clip bg-ivory-100 text-charcoal">
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <SiteHeader />

      <main id="main">
        {/* Hero */}
        <section className="relative overflow-hidden">
          <div
            className="pointer-events-none absolute -top-24 -left-32 h-[28rem] w-[28rem] rounded-full bg-wheat-300/35 blur-3xl"
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute top-40 -right-24 h-[26rem] w-[26rem] rounded-full bg-forest-100/70 blur-3xl"
            aria-hidden="true"
          />

          <div className="relative mx-auto grid max-w-7xl items-center gap-14 px-5 pt-12 pb-16 sm:px-8 sm:pt-16 lg:grid-cols-[1.04fr_0.96fr] lg:gap-10 lg:pt-20 lg:pb-24">
            <div className="motion-safe:animate-rise">
              <span className="inline-flex items-center gap-2 rounded-full border border-forest-800/15 bg-ivory-50 px-3.5 py-1.5 text-[11px] font-semibold tracking-[0.12em] text-forest-800 uppercase shadow-card">
                <span className="h-1.5 w-1.5 rounded-full bg-ember-500" />
                Winter Hacks 2026 · WeMakeDevs × AWS Builder Center
              </span>

              <h1 className="mt-6 font-display text-[2.65rem] leading-[1.03] font-semibold tracking-[-0.025em] text-forest-950 sm:text-6xl xl:text-[4.35rem]">
                Warmth Should Reach{' '}
                <em className="font-medium text-ember-600 italic">Everyone.</em>
              </h1>

              <p className="mt-6 max-w-xl text-[1.06rem] leading-relaxed text-ink-soft sm:text-lg">
                BlanketRun brings donors, shelters, and volunteers together to make winter relief
                faster, more transparent, and easier to coordinate.
              </p>

              <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
                <Link to="/app/donations" className={buttonStyles({ size: 'lg' })}>
                  Donate Winter Essentials <ArrowRightIcon className="h-4.5 w-4.5" />
                </Link>
                <Link to="/app/requests" className={buttonStyles({ variant: 'secondary', size: 'lg' })}>
                  Request Winter Support
                </Link>
                <Link to="/app/deliveries" className={buttonStyles({ variant: 'ghost', size: 'lg' })}>
                  Volunteer to Deliver
                </Link>
              </div>

              <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-ink-soft">
                <span className="inline-flex items-center gap-2">
                  <CloudIcon className="h-4 w-4 text-forest-700" />
                  Serverless by design: AWS Lambda, API Gateway, DynamoDB
                </span>
                <span className="inline-flex items-center gap-2">
                  <ShieldIcon className="h-4 w-4 text-ember-600" />
                  Admin actions protected by access key
                </span>
              </div>
            </div>

            <div className="motion-safe:animate-rise [animation-delay:120ms]">
              <HeroVisual />
            </div>
          </div>
        </section>

        {/* Sample impact stats */}
        <section aria-labelledby="sample-stats-title" className="border-y border-line bg-ivory-50/80">
          <div className="mx-auto max-w-7xl px-5 py-10 sm:px-8 sm:py-12">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="text-[11px] font-semibold tracking-[0.16em] text-ember-700 uppercase">
                  What a coordinated winter looks like
                </p>
                <h2 id="sample-stats-title" className="mt-1.5 font-display text-2xl tracking-tight text-forest-950 sm:text-[1.7rem]">
                  Small items, measured impact.
                </h2>
              </div>
              <p className="inline-flex max-w-sm items-start gap-2 text-xs leading-relaxed text-ink-soft">
                <span className="mt-px shrink-0 rounded-full border border-wheat-700/25 bg-wheat-100 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-wheat-700 uppercase">
                  Sample data
                </span>
                Illustrative pilot figures for this demo. They are not real collection totals.
              </p>
            </div>

            <dl className="mt-8 grid grid-cols-2 gap-x-6 gap-y-8 lg:grid-cols-4">
              {SAMPLE_STATS.map((stat) => (
                <div key={stat.label} className="flex flex-col border-l-2 border-forest-800/15 pl-4 sm:pl-5">
                  <dt className="order-2 mt-1.5 text-sm leading-snug text-ink-soft">{stat.label}</dt>
                  <dd className="order-1 font-display text-4xl leading-none font-semibold tracking-tight text-forest-950 sm:text-[2.75rem]">
                    {stat.value}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        {/* Donation categories */}
        <section aria-labelledby="categories-title" className="mx-auto max-w-7xl px-5 py-16 sm:px-8 sm:py-20">
          <div className="max-w-2xl">
            <p className="text-[11px] font-semibold tracking-[0.16em] text-ember-700 uppercase">
              What you can give
            </p>
            <h2
              id="categories-title"
              className="mt-3 font-display text-4xl leading-[1.08] font-semibold tracking-[-0.02em] text-forest-950 sm:text-[2.9rem]"
            >
              Winter essentials that move fastest.
            </h2>
            <p className="mt-4 text-[1.02rem] leading-relaxed text-ink-soft">
              List clean items you already own. Every listing states its quantity, condition and
              collection point, so shelters know exactly what is real.
            </p>
          </div>

          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                itemType: 'blanket' as const,
                title: 'Blankets',
                body: 'Wool, fleece or quilted blankets for night shelters and family rooms.',
                tile: 'bg-forest-100 text-forest-800',
              },
              {
                itemType: 'jacket' as const,
                title: 'Jackets',
                body: 'Insulated coats for children and adults, with working zips.',
                tile: 'bg-ember-100 text-ember-700',
              },
              {
                itemType: 'sweater' as const,
                title: 'Sweaters',
                body: 'Knitted layers in good condition, washed and ready to wear.',
                tile: 'bg-wheat-100 text-wheat-700',
              },
              {
                itemType: 'winter_kit' as const,
                title: 'Winter kits',
                body: 'Socks, gloves, caps and thermal clothing packed together for one person.',
                tile: 'bg-forest-100 text-forest-800',
              },
            ].map((category) => (
              <article
                key={category.itemType}
                className="rounded-[28px] border border-line bg-ivory-50 p-6 shadow-card sm:p-7"
              >
                <span className={`grid h-12 w-12 place-items-center rounded-2xl ${category.tile}`}>
                  <ItemIcon type={category.itemType} className="h-6 w-6" />
                </span>
                <h3 className="mt-5 font-display text-[1.5rem] leading-tight font-semibold tracking-tight text-forest-950">
                  {category.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-ink-soft">{category.body}</p>
              </article>
            ))}
          </div>
        </section>

        {/* Problem */}
        <section aria-labelledby="problem-title" className="mx-auto max-w-7xl px-5 py-20 sm:px-8 sm:py-28">
          <div className="grid gap-12 lg:grid-cols-[0.9fr_1.1fr] lg:gap-16">
            <div>
              <p className="text-[11px] font-semibold tracking-[0.16em] text-ember-700 uppercase">
                The winter gap
              </p>
              <h2
                id="problem-title"
                className="mt-3 font-display text-4xl leading-[1.08] font-semibold tracking-[-0.02em] text-forest-950 sm:text-[2.9rem]"
              >
                Winter does not wait for paperwork.
              </h2>
              <p className="mt-5 max-w-md text-[1.02rem] leading-relaxed text-ink-soft">
                Most neighborhoods already have enough warm clothes for the season. The hard part is
                knowing what exists, who needs it most and how it gets there before the temperature
                drops.
              </p>
              <div className="blanket-stripes mt-8 h-1.5 w-32 rounded-full" aria-hidden="true" />
            </div>

            <ul className="divide-y divide-line border-y border-line">
              {PROBLEMS.map((problem) => (
                <li key={problem.n} className="grid gap-3 py-7 sm:grid-cols-[3.5rem_1fr] sm:gap-5">
                  <span className="font-display text-xl text-ember-600">{problem.n}</span>
                  <div>
                    <h3 className="font-display text-[1.4rem] leading-snug font-semibold tracking-tight text-forest-950">
                      {problem.title}
                    </h3>
                    <p className="mt-1.5 max-w-xl text-[15px] leading-relaxed text-ink-soft">
                      {problem.body}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* How it works */}
        <section id="how-it-works" aria-labelledby="how-title" className="bg-forest-950 text-ivory-100">
          <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 sm:py-24">
            <div className="max-w-2xl">
              <p className="text-[11px] font-semibold tracking-[0.16em] text-ember-300 uppercase">
                How BlanketRun works
              </p>
              <h2
                id="how-title"
                className="mt-3 font-display text-4xl leading-[1.08] font-semibold tracking-[-0.02em] text-ivory-50 sm:text-[2.9rem]"
              >
                From a spare closet to a warm night, in four steps.
              </h2>
              <p className="mt-4 text-[1.02rem] leading-relaxed text-ivory-100/70">
                One shared record of stock, requests and routes. Every step is visible to the next
                person in the chain.
              </p>
            </div>

            <ol className="mt-12 grid gap-8 sm:grid-cols-2 lg:grid-cols-4 lg:gap-6">
              {STEPS.map((step, index) => (
                <li key={step.n} className="relative">
                  <div className="flex items-center gap-3">
                    <span className="grid h-11 w-11 place-items-center rounded-full border border-ivory-100/20 bg-ivory-50/5 font-display text-lg text-ember-300">
                      {step.n}
                    </span>
                    {index < STEPS.length - 1 && (
                      <span
                        className="hidden h-px flex-1 bg-gradient-to-r from-ivory-100/25 to-transparent lg:block"
                        aria-hidden="true"
                      />
                    )}
                  </div>
                  <p className="mt-5 text-[10px] font-semibold tracking-[0.16em] text-ember-300 uppercase">
                    {step.role}
                  </p>
                  <h3 className="mt-1.5 font-display text-[1.45rem] leading-snug font-semibold tracking-tight text-ivory-50">
                    {step.title}
                  </h3>
                  <p className="mt-2 text-[15px] leading-relaxed text-ivory-100/70">{step.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Roles */}
        <section id="roles" aria-labelledby="roles-title" className="mx-auto max-w-7xl px-5 py-20 sm:px-8 sm:py-28">
          <div className="max-w-2xl">
            <p className="text-[11px] font-semibold tracking-[0.16em] text-ember-700 uppercase">
              Who it is for
            </p>
            <h2
              id="roles-title"
              className="mt-3 font-display text-4xl leading-[1.08] font-semibold tracking-[-0.02em] text-forest-950 sm:text-[2.9rem]"
            >
              One shared view. Four ways to help.
            </h2>
          </div>

          <div className="mt-12 grid gap-6 lg:grid-cols-3">
            {ROLES.map((role) => (
              <article
                key={role.id}
                id={role.id}
                className="flex h-full flex-col rounded-[28px] border border-line bg-ivory-50 p-7 shadow-card transition duration-200 hover:-translate-y-0.5 hover:shadow-lift sm:p-8"
              >
                <span className={`grid h-12 w-12 place-items-center rounded-2xl ${role.tile}`}>
                  {role.icon}
                </span>
                <p className="mt-6 text-[11px] font-semibold tracking-[0.16em] text-ember-700 uppercase">
                  {role.eyebrow}
                </p>
                <h3 className="mt-2 font-display text-[1.75rem] leading-tight font-semibold tracking-tight text-forest-950">
                  {role.title}
                </h3>
                <p className="mt-3 text-[15px] leading-relaxed text-ink-soft">{role.body}</p>

                <ul className="mt-6 space-y-3">
                  {role.points.map((point) => (
                    <li key={point} className="flex items-start gap-2.5 text-sm leading-relaxed text-charcoal">
                      <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-forest-50 text-forest-700">
                        <CheckIcon className="h-3 w-3" />
                      </span>
                      {point}
                    </li>
                  ))}
                </ul>

                <div className="mt-8 flex flex-1 items-end">
                  <Link
                    to={role.to}
                    className="group inline-flex items-center gap-2 rounded-full text-sm font-semibold text-forest-800 transition hover:text-ember-700"
                  >
                    {role.cta}
                    <ArrowRightIcon className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                  </Link>
                </div>
              </article>
            ))}
          </div>

          {/* Admin strip */}
          <div className="mt-6 flex flex-col gap-7 rounded-[28px] bg-forest-800 p-7 text-ivory-50 sm:p-9 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-2xl">
              <div className="flex items-center gap-3">
                <span className="grid h-11 w-11 place-items-center rounded-2xl bg-ivory-50/10 text-ember-300">
                  <UsersIcon className="h-5.5 w-5.5" />
                </span>
                <p className="text-[11px] font-semibold tracking-[0.16em] text-ember-300 uppercase">
                  For admins & coordinators
                </p>
              </div>
              <h3 className="mt-4 font-display text-[1.8rem] leading-tight font-semibold tracking-tight text-ivory-50 sm:text-[2rem]">
                See the whole winter, not just one shelf.
              </h3>
              <p className="mt-2.5 text-[15px] leading-relaxed text-ivory-100/75">
                Total donations, items available, pending shelter requests, active volunteers and
                completed deliveries in one dashboard, with recent activity and a category breakdown.
              </p>
            </div>
            <Link
              to="/app/admin"
              className={buttonStyles({
                variant: 'secondary',
                size: 'lg',
                className: 'shrink-0 border-ivory-50/25 bg-ivory-50 text-forest-900 hover:bg-white',
              })}
            >
              Open admin dashboard <ArrowRightIcon className="h-4.5 w-4.5" />
            </Link>
          </div>
        </section>

        {/* Trust and safety */}
        <section aria-labelledby="trust-title" className="border-y border-line bg-ivory-50/80">
          <div className="mx-auto grid max-w-7xl gap-10 px-5 py-16 sm:px-8 sm:py-20 lg:grid-cols-[0.9fr_1.1fr] lg:gap-16">
            <div>
              <p className="text-[11px] font-semibold tracking-[0.16em] text-ember-700 uppercase">
                Trust and safety
              </p>
              <h2
                id="trust-title"
                className="mt-3 font-display text-4xl leading-[1.08] font-semibold tracking-[-0.02em] text-forest-950 sm:text-[2.6rem]"
              >
                Honest stock. Protected actions.
              </h2>
              <p className="mt-4 max-w-md text-[15px] leading-relaxed text-ink-soft">
                BlanketRun is careful with every count and every private detail. Demo mode is
                clearly labelled while sign-in is still being built.
              </p>
            </div>
            <ul className="grid gap-5 sm:grid-cols-2">
              {[
                {
                  title: 'Stock cannot go negative',
                  body: 'The server validates every change, and DynamoDB conditional writes stop two actions from breaking the same count.',
                },
                {
                  title: 'One volunteer per route',
                  body: 'A claim is atomic. The claimer gets a private token, and only that token can move the delivery forward.',
                },
                {
                  title: 'Protected admin actions',
                  body: 'Approving, rejecting and creating deliveries need an admin access key that the server checks on every call.',
                },
                {
                  title: 'Private details stay private',
                  body: 'Shelter and volunteer contacts are kept out of public responses. No AWS keys are ever placed in the browser.',
                },
              ].map((point) => (
                <li key={point.title} className="flex gap-3">
                  <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-forest-50 text-forest-700">
                    <ShieldIcon className="h-4 w-4" />
                  </span>
                  <div>
                    <h3 className="font-semibold text-forest-950">{point.title}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-ink-soft">{point.body}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Mission band */}
        <section className="bg-ivory-200/70">
          <div className="mx-auto max-w-4xl px-5 py-16 text-center sm:px-8 sm:py-20">
            <div className="blanket-stripes mx-auto h-1.5 w-24 rounded-full" aria-hidden="true" />
            <p className="mt-7 font-display text-[1.8rem] leading-[1.25] font-medium tracking-[-0.015em] text-forest-950 italic sm:text-[2.4rem]">
              “A blanket is small. The distance between a spare closet and a cold night does not
              have to be.”
            </p>
            <p className="mt-5 text-sm font-medium tracking-wide text-ink-soft">
              The BlanketRun team · Winter Hacks 2026
            </p>
          </div>
        </section>

        {/* Final CTA */}
        <section aria-labelledby="cta-title" className="mx-auto max-w-7xl px-5 py-20 sm:px-8 sm:py-24">
          <div className="relative overflow-hidden rounded-[36px] border border-line bg-gradient-to-br from-ivory-50 via-ivory-50 to-ember-100/70 px-6 py-12 shadow-card sm:px-12 sm:py-16">
            <div
              className="weave pointer-events-none absolute -right-8 -bottom-10 h-44 w-44 rounded-full opacity-60"
              aria-hidden="true"
            />
            <div className="relative max-w-2xl">
              <p className="text-[11px] font-semibold tracking-[0.16em] text-ember-700 uppercase">
                Try it now
              </p>
              <h2
                id="cta-title"
                className="mt-3 font-display text-3xl leading-[1.1] font-semibold tracking-[-0.02em] text-forest-950 sm:text-[2.6rem]"
              >
                Follow one donation from listing to a warm night.
              </h2>
              <p className="mt-4 text-[1.02rem] leading-relaxed text-ink-soft">
                Open the demo as a donor, list what you have, and watch stock move from available to
                reserved to delivered.
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
                <Link to="/app/donations" className={buttonStyles({ size: 'lg' })}>
                  Donate Winter Essentials <ArrowRightIcon className="h-4.5 w-4.5" />
                </Link>
                <Link to="/app/requests" className={buttonStyles({ variant: 'secondary', size: 'lg' })}>
                  Request Winter Support
                </Link>
                <Link to="/app/deliveries" className={buttonStyles({ variant: 'ghost', size: 'lg' })}>
                  Volunteer to Deliver
                </Link>
              </div>
              <p className="mt-4 text-xs text-ink-soft">
                Demo mode has no Amazon Cognito sign-in yet. Admin actions need an access key, and
                sample records are labelled “Sample”. Do not enter real personal data.
              </p>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
