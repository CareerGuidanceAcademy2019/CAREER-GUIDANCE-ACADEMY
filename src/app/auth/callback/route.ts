import { NextResponse } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import type { EmailOtpType } from '@supabase/supabase-js';

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const token_hash = searchParams.get('token_hash');
  const type = searchParams.get('type') as EmailOtpType | null;
  const nextParam = searchParams.get('next');
  const errorParam = searchParams.get('error_description') || searchParams.get('error');

  // If Supabase returned an explicit error in query string
  if (errorParam) {
    return NextResponse.redirect(`${origin}/login?error=${encodeURIComponent(errorParam)}`);
  }

  // Open-redirect safe destination validator (only relative single-slash paths without scheme/userinfo)
  const safeNext = (target: string | null, fallback: string) => {
    if (
      target &&
      target.startsWith('/') &&
      !target.startsWith('//') &&
      !target.startsWith('/\\') &&
      !target.includes(':') &&
      !target.includes('@')
    ) {
      return target;
    }
    return fallback;
  };

  // Determine intelligent target redirection
  const defaultTarget = type === 'recovery' ? '/reset-password' : '/login?confirmed=true';
  const targetNext = safeNext(nextParam, defaultTarget);

  const cookieStore = await cookies();
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch {}
        },
      },
    }
  );

  // Flow 1: PKCE authorization code exchange
  if (code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error && data.session?.user) {
      // Activate profile ONLY if it was awaiting email confirmation AND is a student (never auto-activate Pending admin/faculty accounts)
      try {
        await supabase
          .from('profiles')
          .update({ status: 'Active' })
          .eq('id', data.session.user.id)
          .eq('role', 'student')
          .in('status', ['Pending', 'Unconfirmed']);
      } catch {}

      return NextResponse.redirect(`${origin}${targetNext}`);
    }
  }

  // Flow 2: Token hash verification (Supabase email link / OTP hash)
  if (token_hash && type) {
    const { data, error } = await supabase.auth.verifyOtp({
      token_hash,
      type,
    });
    if (!error && data.user) {
      try {
        await supabase
          .from('profiles')
          .update({ status: 'Active' })
          .eq('id', data.user.id)
          .eq('role', 'student')
          .in('status', ['Pending', 'Unconfirmed']);
      } catch {}

      return NextResponse.redirect(`${origin}${targetNext}`);
    }
  }

  // Fallback redirection based on intent
  if (type === 'recovery') {
    return NextResponse.redirect(`${origin}/reset-password`);
  }
  return NextResponse.redirect(`${origin}/login?confirmed=true`);
}
