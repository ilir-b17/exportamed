/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { ReactNode } from 'react';
import { CheckCircle2, XCircle, ArrowRight, ArrowLeft, Mail } from 'lucide-react';
import type { Page } from './App';

function ResultShell({ children }: { children: ReactNode }) {
  return (
    <div className="bg-slate-50 min-h-screen flex items-center justify-center px-6 pt-[140px] pb-20">
      <div className="w-full max-w-lg bg-white rounded-2xl shadow-sm border border-slate-200 p-8 sm:p-10 text-center">
        {children}
      </div>
    </div>
  );
}

export function OrderSuccessPage({ navigateTo }: { navigateTo: (page: Page) => void }) {
  return (
    <ResultShell>
      <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-emerald-100 mb-6">
        <CheckCircle2 className="h-8 w-8 text-emerald-600" />
      </div>
      <h1 className="text-2xl font-bold text-slate-900 mb-2">Order received</h1>
      <p className="text-slate-600 leading-relaxed mb-8">
        Thank you — your order is confirmed and a receipt has been emailed to you. If you
        chose a monthly refill, your plan is now active and you can manage or cancel it any
        time. Our trade desk will confirm dispatch shortly. For questions, contact{' '}
        <a
          href="mailto:office@exportamed.com"
          className="font-semibold text-blue-900 hover:underline"
        >
          office@exportamed.com
        </a>
        .
      </p>
      <div className="flex flex-col sm:flex-row gap-3 justify-center">
        <button
          onClick={() => navigateTo('home')}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded bg-blue-950 px-6 py-3.5 text-sm font-semibold text-white shadow-md transition-all hover:bg-blue-900 cursor-pointer border-none"
        >
          Back to Home <ArrowRight className="h-4 w-4" />
        </button>
        <button
          onClick={() => navigateTo('order')}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded border border-slate-300 bg-white px-6 py-3.5 text-sm font-semibold text-slate-700 shadow-sm transition-all hover:bg-slate-50 cursor-pointer"
        >
          Place another order
        </button>
      </div>
    </ResultShell>
  );
}

export function OrderCancelledPage({ navigateTo }: { navigateTo: (page: Page) => void }) {
  return (
    <ResultShell>
      <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-slate-100 mb-6">
        <XCircle className="h-8 w-8 text-slate-500" />
      </div>
      <h1 className="text-2xl font-bold text-slate-900 mb-2">Checkout cancelled</h1>
      <p className="text-slate-600 leading-relaxed mb-8">
        No payment was taken and you have not been charged. Your cart was cleared when you
        left the page — you're welcome to start a new order any time.
      </p>
      <div className="flex flex-col sm:flex-row gap-3 justify-center">
        <button
          onClick={() => navigateTo('order')}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded bg-blue-950 px-6 py-3.5 text-sm font-semibold text-white shadow-md transition-all hover:bg-blue-900 cursor-pointer border-none"
        >
          <ArrowLeft className="h-4 w-4" /> Return to Order
        </button>
        <a
          href="mailto:office@exportamed.com"
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded border border-slate-300 bg-white px-6 py-3.5 text-sm font-semibold text-slate-700 shadow-sm transition-all hover:bg-slate-50 cursor-pointer"
        >
          <Mail className="h-4 w-4" /> Contact us
        </a>
      </div>
    </ResultShell>
  );
}
