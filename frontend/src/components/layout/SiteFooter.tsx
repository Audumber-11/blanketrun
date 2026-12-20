import { Link } from 'react-router-dom';
import { Logo } from './Logo';

export function SiteFooter() {
  return (
    <footer className="bg-forest-950 text-ivory-100">
      <div className="mx-auto grid max-w-7xl gap-10 px-5 py-14 sm:px-8 md:grid-cols-[1.4fr_1fr_1fr]">
        <div>
          <Logo tone="light" />
          <p className="mt-4 max-w-sm text-sm leading-relaxed text-ivory-100/70">
            Every blanket finds someone who needs it. BlanketRun connects donors, collection points,
            volunteers and shelters in one shared view.
          </p>
          <div className="blanket-stripes mt-6 h-1.5 w-28 rounded-full" aria-hidden="true" />
        </div>

        <div>
          <h2 className="text-xs font-semibold tracking-[0.16em] text-ivory-100/50 uppercase">Explore</h2>
          <ul className="mt-4 space-y-2.5 text-sm">
            <li><a href="#how-it-works" className="text-ivory-100/80 transition hover:text-ivory-50">How it works</a></li>
            <li><a href="#roles" className="text-ivory-100/80 transition hover:text-ivory-50">Who it is for</a></li>
            <li><Link to="/app" className="text-ivory-100/80 transition hover:text-ivory-50">Demo workspace</Link></li>
            <li><Link to="/app/donations" className="text-ivory-100/80 transition hover:text-ivory-50">Donation inventory</Link></li>
            <li><Link to="/app/requests" className="text-ivory-100/80 transition hover:text-ivory-50">Shelter requests</Link></li>
            <li><Link to="/app/deliveries" className="text-ivory-100/80 transition hover:text-ivory-50">Volunteer deliveries</Link></li>
            <li><Link to="/app/admin" className="text-ivory-100/80 transition hover:text-ivory-50">Admin dashboard</Link></li>
          </ul>
        </div>

        <div>
          <h2 className="text-xs font-semibold tracking-[0.16em] text-ivory-100/50 uppercase">Good to know</h2>
          <ul className="mt-4 space-y-2.5 text-sm leading-relaxed text-ivory-100/75">
            <li>Demo mode: admin actions need an access key.</li>
            <li>Volunteers get a private claim token for each route.</li>
            <li>Sample data is always labelled.</li>
            <li>Serverless by design on AWS.</li>
          </ul>
        </div>
      </div>

      <div className="border-t border-ivory-100/10">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 px-5 py-5 text-xs text-ivory-100/55 sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <p>© {new Date().getFullYear()} BlanketRun. Built for Winter Hacks 2026 by WeMakeDevs × AWS Builder Center.</p>
          <p>Made with care for cold nights.</p>
        </div>
      </div>
    </footer>
  );
}
