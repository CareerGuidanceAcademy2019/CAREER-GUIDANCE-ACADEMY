'use client';

import React from 'react';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 text-slate-900 flex items-center justify-center p-6 font-sans">
        <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 shadow-lg p-6 text-center space-y-4">
          <div className="w-12 h-12 rounded-full bg-red-50 text-red-600 flex items-center justify-center mx-auto font-bold text-xl">
            !
          </div>
          <h1 className="text-lg font-extrabold text-slate-900">Something went wrong</h1>
          <p className="text-sm text-slate-600">
            An unexpected error occurred while loading the Career Guidance Academy portal.
          </p>
          {error?.digest && (
            <p className="text-[11px] font-mono text-slate-400">Reference: {error.digest}</p>
          )}
          <div className="flex items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => reset()}
              className="px-4 py-2 rounded-xl bg-[#0056b3] hover:bg-blue-700 text-white text-sm font-bold transition-colors cursor-pointer"
            >
              Try Again
            </button>
            <a
              href="/"
              className="px-4 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-semibold transition-colors"
            >
              Go Home
            </a>
          </div>
        </div>
      </body>
    </html>
  );
}
