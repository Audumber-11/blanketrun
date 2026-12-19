import { CheckIcon } from '../../components/ui/Icons';
import { ItemIcon } from '../donations/ItemIcon';

/**
 * Illustrative product collage for the hero: a donation, a matched shelter
 * request and a volunteer on the way. It is decorative (aria-hidden).
 */
export function HeroVisual() {
  return (
    <div className="relative mx-auto w-full max-w-[560px] select-none" aria-hidden="true">
      <div className="absolute inset-x-2 top-8 bottom-8 rounded-[48px] bg-gradient-to-br from-forest-100 via-ivory-200 to-ember-100" />
      <div className="weave absolute -top-1 -right-1 h-28 w-28 rounded-full opacity-70 sm:h-36 sm:w-36" />
      <div className="absolute bottom-10 -left-2 h-24 w-24 rounded-full bg-wheat-300/60 blur-2xl" />

      <div className="relative px-5 py-10 sm:px-10 sm:py-12">
        <div className="blanket-stripes mb-6 h-1.5 w-24 rounded-full" />

        <div className="relative z-10 w-[88%] motion-safe:animate-float">
          <div className="-rotate-2 rounded-[26px] border border-line bg-ivory-50 p-5 shadow-lift">
            <div className="flex items-center justify-between text-[10px] font-semibold tracking-[0.16em] text-ink-soft uppercase">
              <span>New donation</span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-forest-100 px-2.5 py-1 tracking-normal text-forest-800">
                <span className="h-1.5 w-1.5 rounded-full bg-forest-700" /> Listed
              </span>
            </div>
            <div className="mt-4 flex items-center gap-4">
              <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-forest-800 text-ivory-50">
                <ItemIcon type="blanket" className="h-6 w-6" />
              </div>
              <div className="min-w-0">
                <p className="font-display text-[1.55rem] leading-tight tracking-tight text-forest-950">
                  18 wool blankets
                </p>
                <p className="mt-0.5 text-sm text-ink-soft">New · Maple Street Library</p>
              </div>
            </div>
          </div>
        </div>

        <div className="relative z-0 -my-1 h-16 sm:h-20">
          <svg viewBox="0 0 320 90" className="h-full w-full" fill="none" preserveAspectRatio="none">
            <path
              d="M40 6 C 60 80, 230 80, 262 84"
              stroke="#173F35"
              strokeWidth="2"
              strokeDasharray="2 9"
              strokeLinecap="round"
              opacity="0.4"
            />
          </svg>
          <span className="absolute top-1/2 left-1/2 inline-flex -translate-x-1/2 -translate-y-1/2 items-center gap-2 rounded-full border border-line bg-ivory-50 px-3.5 py-1.5 text-[11px] font-semibold whitespace-nowrap text-forest-800 shadow-card">
            <CheckIcon className="h-3.5 w-3.5 text-ember-600" /> Matched to a shelter request
          </span>
        </div>

        <div className="relative z-10 ml-auto w-[90%] motion-safe:animate-float [animation-delay:1.2s]">
          <div className="rotate-1 rounded-[26px] border border-line bg-ivory-50 p-5 shadow-lift">
            <div className="flex items-center justify-between text-[10px] font-semibold tracking-[0.16em] text-ink-soft uppercase">
              <span>Shelter request</span>
              <span className="rounded-full bg-ember-100 px-2.5 py-1 tracking-normal text-ember-700">
                High priority
              </span>
            </div>
            <p className="mt-3 font-display text-[1.55rem] leading-tight tracking-tight text-forest-950">
              Riverside Warm Shelter
            </p>
            <p className="mt-0.5 text-sm text-ink-soft">Needs 12 blankets before the cold snap</p>
            <div className="mt-4">
              <div className="flex h-2.5 overflow-hidden rounded-full bg-ivory-200">
                <span className="w-[58%] rounded-full bg-forest-700" />
                <span className="ml-0.5 w-[22%] rounded-full bg-ember-500" />
              </div>
              <div className="mt-2 flex justify-between text-xs text-ink-soft">
                <span>7 on the way</span>
                <span>3 reserved</span>
                <span>2 to go</span>
              </div>
            </div>
          </div>
        </div>

        <div className="relative z-20 -mt-5 ml-1 w-[86%] sm:ml-4">
          <div className="flex items-center gap-3 rounded-2xl border border-line bg-ivory-50/95 p-3 pr-4 shadow-card backdrop-blur">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-ember-500 font-display text-sm font-semibold text-ivory-50">
              MK
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-forest-950">Maya claimed the route</p>
              <p className="text-xs text-ink-soft">In transit · 25 min to the shelter</p>
            </div>
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-forest-800 text-ivory-50">
              <CheckIcon className="h-3.5 w-3.5" />
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
