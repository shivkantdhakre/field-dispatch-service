import { redirect } from 'next/navigation';
import { LoginForm } from '@/components/LoginForm';
import { getCurrentUser } from '@/lib/auth-server';

export const dynamic = 'force-dynamic';

export default async function LoginPage() {
  const user = await getCurrentUser();
  if (user) {
    redirect('/dashboard');
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-100 px-4 py-12">
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-wider text-sky-700">
          Operations Portal
        </p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
          Field Service Dispatch
        </h1>
        <p className="mt-1.5 text-sm text-slate-600">
          Sign in with your assigned dispatcher or technician account.
        </p>
        <LoginForm />
      </div>
    </main>
  );
}
