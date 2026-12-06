'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Lock, Mail, ArrowRight, UserCheck, Store, Bike, ShieldCheck, Sparkles, CheckCircle2 } from 'lucide-react';
import { useAuthStore } from '@/lib/store/useAuthStore';
import { signInWithGoogleFirebase } from '@/lib/firebase';

export default function LoginPage() {
  const router = useRouter();
  const { login, loginWithGoogle, isLoading, error } = useAuthStore();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [googleAccount, setGoogleAccount] = useState<{
    idToken: string;
    email: string | null;
    name: string | null;
  } | null>(null);
  const [googleRole, setGoogleRole] = useState<'CUSTOMER' | 'SHOPKEEPER' | 'DELIVERY_PARTNER'>('CUSTOMER');
  const [fbPhone, setFbPhone] = useState('');
  const [fbVehicleType, setFbVehicleType] = useState('Motorcycle');
  const [fbVehicleNumber, setFbVehicleNumber] = useState('');
  const [fbStoreName, setFbStoreName] = useState('');
  const [fbStoreAddress, setFbStoreAddress] = useState('');
  const [fbStoreCity, setFbStoreCity] = useState('Gurugram');
  const [fbStorePostalCode, setFbStorePostalCode] = useState('122001');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    try {
      const user = await login(email, password);
      redirectByRole(user.role);
    } catch (err: any) {
      setFormError(err.message || 'Login failed');
    }
  };

  const handleGooglePopup = async () => {
    setFormError(null);
    setGoogleLoading(true);
    try {
      const fb = await signInWithGoogleFirebase();
      setGoogleAccount(fb);
    } catch (err: any) {
      setFormError(err.message || 'Google sign-in failed');
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleCompleteGoogleOnboarding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!googleAccount) return;
    setFormError(null);

    if (googleRole === 'DELIVERY_PARTNER' && (!fbPhone.trim() || !fbVehicleNumber.trim())) {
      setFormError('Please enter your Phone Number and Vehicle Number to continue as Rider.');
      return;
    }
    if (googleRole === 'SHOPKEEPER' && (!fbPhone.trim() || !fbStoreName.trim() || !fbStoreAddress.trim())) {
      setFormError('Please enter your Phone Number, Shop Name, and Shop Address to continue as Shopkeeper.');
      return;
    }

    setGoogleLoading(true);
    try {
      const user = await loginWithGoogle({
        idToken: googleAccount.idToken,
        role: googleRole,
        phone: fbPhone.trim() || undefined,
        vehicleType: googleRole === 'DELIVERY_PARTNER' ? fbVehicleType : undefined,
        vehicleNumber: googleRole === 'DELIVERY_PARTNER' ? fbVehicleNumber.trim().toUpperCase() : undefined,
        storeName: googleRole === 'SHOPKEEPER' ? fbStoreName.trim() : undefined,
        storeAddress: googleRole === 'SHOPKEEPER' ? fbStoreAddress.trim() : undefined,
        storeCity: googleRole === 'SHOPKEEPER' ? fbStoreCity.trim() || 'Gurugram' : undefined,
        storePostalCode: googleRole === 'SHOPKEEPER' ? fbStorePostalCode.trim() || '122001' : undefined,
      });
      redirectByRole(user.role);
    } catch (err: any) {
      setFormError(err.message || 'Could not complete Google login');
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleDemoLogin = async (demoEmail: string, demoRole: string, demoPass = '2026@prerna') => {
    setFormError(null);
    setEmail(demoEmail);
    setPassword(demoPass);
    try {
      const user = await login(demoEmail, demoPass);
      redirectByRole(user.role);
    } catch (err: any) {
      setFormError(err.message || 'Demo login failed');
    }
  };

  const redirectByRole = (role: string) => {
    if (role === 'SHOPKEEPER') {
      window.location.href = '/shopkeeper';
    } else if (role === 'DELIVERY_PARTNER') {
      window.location.href = '/delivery';
    } else if (role === 'ADMIN') {
      window.location.href = '/admin';
    } else {
      window.location.href = '/';
    }
  };

  return (
    <div className="min-h-[80vh] flex items-center justify-center px-4 py-8">
      <div className="w-full max-w-md space-y-6">
        {/* Card Header */}
        <div className="text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-[#D9700F] text-white flex items-center justify-center font-black text-2xl mx-auto shadow-md shadow-orange-500/20">
            P
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-[#6B3A0A] tracking-tight">
            Welcome to Prerna Store
          </h1>
          <p className="text-xs sm:text-sm text-[#8C6D53]">
            Sign in to your account to order or manage operations
          </p>
        </div>

        {/* University Panel Fast Login Pills */}
        <div className="bg-white rounded-2xl p-4 border-2 border-[#D9700F]/40 shadow-card space-y-3">
          <div className="flex items-center justify-between text-xs font-bold text-[#6B3A0A]">
            <div className="flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#D9700F]" />
              <span>University Panel Demo Accounts</span>
            </div>
            <span className="text-[10px] bg-[#FFF2E5] text-[#D9700F] font-bold px-2 py-0.5 rounded-full border border-[#D9700F]/30">
              2026@prerna
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs">
            <button
              type="button"
              onClick={() => handleDemoLogin('customer@gmail.com', 'CUSTOMER', '2026@prerna')}
              className="flex items-center gap-2 p-2 rounded-xl border border-[#F0DEC8] hover:border-[#D9700F] hover:bg-[#FFF2E5] text-left transition-all"
            >
              <UserCheck className="w-4 h-4 text-[#D9700F] shrink-0" />
              <div>
                <div className="font-bold text-[#6B3A0A]">Customer</div>
                <div className="text-[10px] text-[#8C6D53]">customer@gmail.com</div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => handleDemoLogin('merchant@gmail.com', 'SHOPKEEPER', '2026@prerna')}
              className="flex items-center gap-2 p-2 rounded-xl border border-[#F0DEC8] hover:border-[#D9700F] hover:bg-[#FFF2E5] text-left transition-all"
            >
              <Store className="w-4 h-4 text-[#D9700F] shrink-0" />
              <div>
                <div className="font-bold text-[#6B3A0A]">Merchant</div>
                <div className="text-[10px] text-[#8C6D53]">merchant@gmail.com</div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => handleDemoLogin('deliverypartner@gmail.com', 'DELIVERY_PARTNER', '2026@prerna')}
              className="flex items-center gap-2 p-2 rounded-xl border border-[#F0DEC8] hover:border-[#D9700F] hover:bg-[#FFF2E5] text-left transition-all"
            >
              <Bike className="w-4 h-4 text-[#D9700F] shrink-0" />
              <div>
                <div className="font-bold text-[#6B3A0A]">Delivery Rider</div>
                <div className="text-[10px] text-[#8C6D53]">deliverypartner@...</div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => handleDemoLogin('admin@gmail.com', 'ADMIN', '2026@prerna')}
              className="flex items-center gap-2 p-2 rounded-xl border border-[#F0DEC8] hover:border-[#D9700F] hover:bg-[#FFF2E5] text-left transition-all"
            >
              <ShieldCheck className="w-4 h-4 text-[#D9700F] shrink-0" />
              <div>
                <div className="font-bold text-[#6B3A0A]">Admin</div>
                <div className="text-[10px] text-[#8C6D53]">admin@gmail.com</div>
              </div>
            </button>
          </div>
        </div>

        {/* Regular Login Form */}
        <div className="bg-white rounded-3xl p-6 sm:p-8 border border-[#F0DEC8] shadow-card">
          {(formError || error) && (
            <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-xl text-xs font-semibold text-red-700">
              {formError || error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-[#6B3A0A] mb-1.5">
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#A66C3E] absolute left-3 top-3 pointer-events-none" />
                <input
                  type="email"
                  required
                  placeholder="name@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full pl-9 pr-3 py-2.5 bg-[#FAF3EB]/50 border border-[#F0DEC8] rounded-xl text-xs sm:text-sm text-[#2D1B0D] placeholder-[#A66C3E]/60 focus:outline-none focus:border-[#D9700F] focus:ring-1 focus:ring-[#D9700F]"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-bold text-[#6B3A0A]">
                  Password
                </label>
                <Link
                  href="/forgot-password"
                  className="text-[11px] font-semibold text-[#D9700F] hover:underline"
                >
                  Forgot password?
                </Link>
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#A66C3E] absolute left-3 top-3 pointer-events-none" />
                <input
                  type="password"
                  required
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-9 pr-3 py-2.5 bg-[#FAF3EB]/50 border border-[#F0DEC8] rounded-xl text-xs sm:text-sm text-[#2D1B0D] placeholder-[#A66C3E]/60 focus:outline-none focus:border-[#D9700F] focus:ring-1 focus:ring-[#D9700F]"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isLoading || googleLoading}
              className="w-full py-3 bg-[#D9700F] text-white rounded-xl font-bold text-sm hover:bg-primary-hover transition-all shadow-md shadow-orange-500/20 flex items-center justify-center gap-2"
            >
              <span>{isLoading ? 'Signing In...' : 'Sign In'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <div className="relative my-5">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-[#F0DEC8]" />
            </div>
            <div className="relative flex justify-center text-[11px] uppercase">
              <span className="bg-white px-3 text-[#8C6D53] font-bold">or continue with</span>
            </div>
          </div>

          {!googleAccount ? (
            <div className="space-y-3 rounded-2xl border border-[#F0DEC8] bg-[#FAF3EB]/40 p-3.5">
              <div>
                <span className="block text-[11px] font-bold text-[#6B3A0A] mb-1.5">
                  Login with Google as:
                </span>
                <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                  {[
                    { id: 'CUSTOMER' as const, label: 'Customer', icon: UserCheck },
                    { id: 'SHOPKEEPER' as const, label: 'Shopkeeper', icon: Store },
                    { id: 'DELIVERY_PARTNER' as const, label: 'Rider', icon: Bike },
                  ].map((opt) => {
                    const Icon = opt.icon;
                    const active = googleRole === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setGoogleRole(opt.id);
                          setFormError(null);
                        }}
                        className={`flex items-center justify-center gap-1 py-2 px-2 rounded-xl font-bold border transition-all ${
                          active
                            ? 'bg-[#D9700F] text-white border-[#D9700F] shadow-sm'
                            : 'bg-white text-[#6B3A0A] border-[#F0DEC8] hover:border-[#D9700F]'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="button"
                onClick={handleGooglePopup}
                disabled={isLoading || googleLoading}
                className="w-full py-2.5 bg-white border-2 border-[#F0DEC8] hover:border-[#D9700F] hover:bg-[#FFF9F3] text-[#6B3A0A] rounded-xl font-bold text-xs sm:text-sm transition-all flex items-center justify-center gap-2.5 disabled:opacity-60 shadow-sm"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
                <span>
                  {googleLoading
                    ? 'Connecting Google...'
                    : `Continue with Google as ${
                        googleRole === 'DELIVERY_PARTNER'
                          ? 'Rider'
                          : googleRole === 'SHOPKEEPER'
                          ? 'Shopkeeper'
                          : 'Customer'
                      }`}
                </span>
              </button>
            </div>
          ) : (
            <form
              onSubmit={handleCompleteGoogleOnboarding}
              className="space-y-3 rounded-2xl border-2 border-emerald-200 bg-emerald-50/40 p-4"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 text-xs text-emerald-800 font-bold">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <div>
                    <div>{googleAccount.name || 'Google Account Verified'}</div>
                    <div className="text-[10px] font-medium text-emerald-700">{googleAccount.email}</div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setGoogleAccount(null);
                    setFormError(null);
                  }}
                  className="text-[10px] font-bold text-[#8C6D53] hover:text-[#D9700F]"
                >
                  Change
                </button>
              </div>

              <div>
                <span className="block text-[11px] font-bold text-[#6B3A0A] mb-1.5">
                  Select how you want to continue:
                </span>
                <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                  {[
                    { id: 'CUSTOMER' as const, label: 'Customer', icon: UserCheck },
                    { id: 'SHOPKEEPER' as const, label: 'Shopkeeper', icon: Store },
                    { id: 'DELIVERY_PARTNER' as const, label: 'Rider', icon: Bike },
                  ].map((opt) => {
                    const Icon = opt.icon;
                    const active = googleRole === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setGoogleRole(opt.id);
                          setFormError(null);
                        }}
                        className={`flex items-center justify-center gap-1 py-2 px-2 rounded-xl font-bold border transition-all ${
                          active
                            ? 'bg-[#D9700F] text-white border-[#D9700F] shadow-sm'
                            : 'bg-white text-[#6B3A0A] border-[#F0DEC8] hover:border-[#D9700F]'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2 text-xs">
                <input
                  type="tel"
                  required={googleRole !== 'CUSTOMER'}
                  placeholder={googleRole === 'CUSTOMER' ? 'Phone Number (optional)' : 'Phone Number *'}
                  value={fbPhone}
                  onChange={(e) => setFbPhone(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-[#F0DEC8] rounded-xl text-xs text-[#2D1B0D] placeholder-[#A66C3E]/60 focus:outline-none focus:border-[#D9700F]"
                />

                {googleRole === 'DELIVERY_PARTNER' && (
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={fbVehicleType}
                      onChange={(e) => setFbVehicleType(e.target.value)}
                      className="w-full px-2.5 py-2 bg-white border border-[#F0DEC8] rounded-xl text-xs text-[#2D1B0D] focus:outline-none focus:border-[#D9700F]"
                    >
                      <option value="Motorcycle">Motorcycle</option>
                      <option value="EV Bike">EV Bike</option>
                      <option value="Scooter">Scooter</option>
                      <option value="Bicycle">Bicycle</option>
                    </select>
                    <input
                      type="text"
                      required
                      placeholder="Vehicle No. * (HR-26-...)"
                      value={fbVehicleNumber}
                      onChange={(e) => setFbVehicleNumber(e.target.value.toUpperCase())}
                      className="w-full px-3 py-2 bg-white border border-[#F0DEC8] rounded-xl text-xs uppercase text-[#2D1B0D] placeholder-[#A66C3E]/60 focus:outline-none focus:border-[#D9700F]"
                    />
                  </div>
                )}

                {googleRole === 'SHOPKEEPER' && (
                  <div className="space-y-2">
                    <input
                      type="text"
                      required
                      placeholder="Shop / Store Name *"
                      value={fbStoreName}
                      onChange={(e) => setFbStoreName(e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-[#F0DEC8] rounded-xl text-xs text-[#2D1B0D] placeholder-[#A66C3E]/60 focus:outline-none focus:border-[#D9700F]"
                    />
                    <input
                      type="text"
                      required
                      placeholder="Shop Address *"
                      value={fbStoreAddress}
                      onChange={(e) => setFbStoreAddress(e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-[#F0DEC8] rounded-xl text-xs text-[#2D1B0D] placeholder-[#A66C3E]/60 focus:outline-none focus:border-[#D9700F]"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        placeholder="City"
                        value={fbStoreCity}
                        onChange={(e) => setFbStoreCity(e.target.value)}
                        className="w-full px-3 py-2 bg-white border border-[#F0DEC8] rounded-xl text-xs text-[#2D1B0D] focus:outline-none focus:border-[#D9700F]"
                      />
                      <input
                        type="text"
                        placeholder="Pincode"
                        value={fbStorePostalCode}
                        onChange={(e) => setFbStorePostalCode(e.target.value)}
                        className="w-full px-3 py-2 bg-white border border-[#F0DEC8] rounded-xl text-xs text-[#2D1B0D] focus:outline-none focus:border-[#D9700F]"
                      />
                    </div>
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={googleLoading}
                className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-black text-xs sm:text-sm transition-all flex items-center justify-center gap-2 disabled:opacity-60 shadow-sm"
              >
                <span>
                  {googleLoading
                    ? 'Saving & Logging In...'
                    : `Continue as ${
                        googleRole === 'DELIVERY_PARTNER'
                          ? 'Rider'
                          : googleRole === 'SHOPKEEPER'
                          ? 'Shopkeeper'
                          : 'Customer'
                      }`}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          )}

          <div className="mt-6 text-center text-xs text-[#8C6D53]">
            Don't have an account?{' '}
            <Link href="/register" className="font-bold text-[#D9700F] hover:underline">
              Register here
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
