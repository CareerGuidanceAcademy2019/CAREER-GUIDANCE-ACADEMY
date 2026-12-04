import { NextResponse } from 'next/server';

export async function POST() {
  return NextResponse.json(
    {
      error:
        'Unauthenticated password reset has been disabled for security. Please use the OTP-verified password recovery flow (/forgot-password).',
    },
    { status: 410 }
  );
}
