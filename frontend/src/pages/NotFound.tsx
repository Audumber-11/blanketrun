import { Link } from 'react-router-dom';
import { AppShell } from '../components/layout/AppShell';
import { buttonStyles } from '../components/ui/Button';
import { ArrowRightIcon } from '../components/ui/Icons';

export default function NotFound() {
  return (
    <AppShell>
      <div className="mx-auto max-w-xl py-12 text-center sm:py-20">
        <p className="font-display text-6xl font-semibold text-ember-600">404</p>
        <h1 className="mt-4 font-display text-3xl font-semibold tracking-tight text-forest-950 sm:text-4xl">
          This route does not exist.
        </h1>
        <p className="mt-3 text-[15px] leading-relaxed text-ink-soft">
          The page may have moved, or the link may be wrong. Go back to the start and try again.
        </p>
        <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
          <Link to="/" className={buttonStyles({ size: 'lg' })}>
            Back to the home page <ArrowRightIcon className="h-4 w-4" />
          </Link>
          <Link to="/app" className={buttonStyles({ variant: 'secondary', size: 'lg' })}>
            Open the demo
          </Link>
        </div>
      </div>
    </AppShell>
  );
}
