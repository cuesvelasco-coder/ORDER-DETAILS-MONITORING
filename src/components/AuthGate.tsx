import { ArrowRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { PWAInstallButton } from './PWAInstallButton';

export function AuthGate() {
  const { signInWithGoogle, signingIn, authError } = useAuth();

  return (
    <div className="min-h-screen bg-[#F4F3EF] flex flex-col">
      <header className="w-full bg-[#121214] border-b border-[#C9961A]/40">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-8">
          <div className="flex items-center gap-3 shrink-0">
            <img
              src="./assets/aistudio/3D_Transparent__3__89e45e74.png"
              alt="Velasco Cues logo"
              referrerPolicy="no-referrer"
              className="w-11 h-11 object-contain scale-[1.2] shrink-0"
            />
            <span className="font-display text-lg font-bold tracking-tight text-[#F5F5F3] whitespace-nowrap shrink-0">
              Order Monitoring
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton />
            <button
              type="button"
              onClick={() => void signInWithGoogle()}
              disabled={signingIn}
              className="px-4 py-2 text-sm font-semibold text-[#121214] bg-[#D4A017] hover:bg-[#E0AF2B] rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              {signingIn ? 'Signing in...' : 'Sign in'}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-5 sm:px-8 py-14">
        <div className="w-full max-w-4xl grid lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          <div className="lg:col-span-7">
            <div className="flex items-center gap-3 mb-5">
              <img
                src="./assets/aistudio/3D_Transparent__3__89e45e74.png"
                alt="Velasco Cues"
                referrerPolicy="no-referrer"
                className="w-16 h-16 object-contain drop-shadow-sm shrink-0"
              />
              <div>
                <p className="font-display text-sm font-bold tracking-wide text-[#141416]">
                  Velasco Cues
                </p>
                <p className="text-xs text-[#8F6504] font-medium">
                  Order Monitoring Workspace
                </p>
              </div>
            </div>
            <h1 className="font-display text-3xl sm:text-4xl lg:text-[2.75rem] font-extrabold tracking-tight text-[#141416] leading-[1.1] text-balance mb-4">
              Track every order from encode to ready to ship.
            </h1>
            <p className="text-base text-slate-600 leading-relaxed max-w-xl mb-8">
              One workspace to log customer orders, attach up to five reference photos, flag priority runs, and update progress percentages in real time.
            </p>

            {authError && (
              <div
                role="alert"
                className="mb-4 rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-800 max-w-xl"
              >
                {authError}
              </div>
            )}

            <button
              type="button"
              onClick={() => void signInWithGoogle()}
              disabled={signingIn}
              className="inline-flex items-center gap-2.5 px-6 py-3 text-sm font-semibold text-[#121214] bg-[#D4A017] hover:bg-[#C29112] rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
            >
              <span>{signingIn ? 'Connecting to Google...' : 'Continue with Google'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="lg:col-span-5 bg-white border border-[#E2DFD5] rounded-xl divide-y divide-[#ECE9E0]">
            <div className="px-6 py-4">
              <p className="font-display text-sm font-bold text-[#141416]">
                <span className="text-[#9A6F08] font-mono mr-1.5">01.</span>Encode
              </p>
              <p className="text-sm text-slate-600 mt-1">
                Customer name, order details, 1–5 reference photos, due date, and initial progress.
              </p>
            </div>
            <div className="px-6 py-4">
              <p className="font-display text-sm font-bold text-[#141416]">
                <span className="text-[#9A6F08] font-mono mr-1.5">02.</span>Summary
              </p>
              <p className="text-sm text-slate-600 mt-1">
                Search, filter, sort, and export every order with due-date urgency and completion percent.
              </p>
            </div>
            <div className="px-6 py-4">
              <p className="font-display text-sm font-bold text-[#141416]">
                <span className="text-[#9A6F08] font-mono mr-1.5">03.</span>Priority
              </p>
              <p className="text-sm text-slate-600 mt-1">
                Focused queue for flagged rush orders with fast inline progress updates.
              </p>
            </div>
            <div className="px-6 py-4">
              <p className="font-display text-sm font-bold text-[#141416]">
                <span className="text-[#9A6F08] font-mono mr-1.5">04.</span>Preview
              </p>
              <p className="text-sm text-slate-600 mt-1">
                Printable order slip with full-size reference photos and update history log.
              </p>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
