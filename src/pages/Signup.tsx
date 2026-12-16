import React, { useState, useEffect } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { BookOpen, Shield, Lock, Mail, Eye, EyeOff, User, Phone, Gift, Sparkles } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from '@/components/ui/card';
import { sendWelcomeEmail } from '@/services/emailService';
import { getApiUrl } from '@/lib/utils';
import { getStoredDeviceMode, normalizeDeviceMode, setStoredDeviceMode, detectHardwareDeviceMode } from '@/utils/deviceMode';

const Signup = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [referralCode, setReferralCode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Extract referral code & preferred device mode from URL query or cached storage
  useEffect(() => {
    const devParam = normalizeDeviceMode(searchParams.get('device'));
    if (devParam) {
      setStoredDeviceMode(devParam);
    }

    const urlRef = searchParams.get('ref') || searchParams.get('referral') || searchParams.get('code');
    if (urlRef) {
      const cleanRef = urlRef.trim().toUpperCase();
      setReferralCode(cleanRef);
      try {
        localStorage.setItem('scholar_ref_code', cleanRef);
      } catch {}
    } else {
      try {
        const storedRef = localStorage.getItem('scholar_ref_code');
        if (storedRef) {
          setReferralCode(storedRef);
        }
      } catch {}
    }
  }, [searchParams]);

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== confirmPassword) {
      setError("Passwords do not match");
      return;
    }

    if (!phone.trim()) {
      setError("Please enter your Phone/WhatsApp number so we can disburse your cash prizes if you rank on the leaderboard.");
      return;
    }
    
    setLoading(true);
    setError('');
    
    try {
      const cleanPhone = phone.trim();
      const cleanEmail = email.trim().toLowerCase();
      const cleanName = fullName.trim();
      const cleanRefCode = referralCode.trim().toUpperCase();

      const isNetErr = (err: any) => {
        const lower = String(err?.message || err?.error_description || err?.msg || '').toLowerCase();
        const status = Number(err?.status || 0);
        return (
          status === 503 ||
          lower.includes('unreachable') ||
          lower.includes('network_error') ||
          lower.includes('failed to fetch') ||
          lower.includes('network') ||
          lower.includes('auth session or user missing')
        );
      };

      const preferredDeviceMode = normalizeDeviceMode(searchParams.get('device')) || getStoredDeviceMode() || detectHardwareDeviceMode();
      setStoredDeviceMode(preferredDeviceMode);

      let data: any = null;
      let signUpError: any = null;
      try {
        const res = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: {
            data: {
              full_name: cleanName,
              phone_number: cleanPhone,
              phone: cleanPhone,
              role: 'student',
              preferred_device_mode: preferredDeviceMode,
              referral_code_used: cleanRefCode || undefined
            }
          }
        });
        data = res.data;
        signUpError = res.error;
      } catch (caught: any) {
        signUpError = caught;
      }

      if (signUpError && isNetErr(signUpError)) {
        try {
          const relayRes = await fetch(getApiUrl('/api/auth/signup'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              email: cleanEmail,
              password,
              fullName: cleanName,
              phone: cleanPhone,
              referralCode: cleanRefCode || undefined
            })
          });
          const relayJson = await relayRes.json().catch(() => ({}));
          if (relayRes.ok && relayJson?.success) {
            data = { user: relayJson.user, session: relayJson.session };
            signUpError = null;
            if (relayJson?.session?.access_token && relayJson?.session?.refresh_token) {
              await supabase.auth.setSession({
                access_token: relayJson.session.access_token,
                refresh_token: relayJson.session.refresh_token
              }).catch(() => {});
            }
          } else if (relayRes.status === 409) {
            signUpError = { message: 'User already registered' };
          } else if (relayJson?.error) {
            signUpError = { message: relayJson.error, code: relayJson.code, status: relayRes.status };
          }
        } catch (_) {}
      }

      if (signUpError) {
        const lowerErr = String(signUpError.message || '').toLowerCase();
        if (lowerErr.includes('user already registered') || lowerErr.includes('already exists')) {
          // Attempt automatic sign-in & account reactivation
          try {
            let signInRes: any = await supabase.auth.signInWithPassword({
              email: cleanEmail,
              password: password
            }).catch((e: any) => ({ data: null, error: e }));

            if (signInRes?.error && isNetErr(signInRes.error)) {
              const relayLogin = await fetch(getApiUrl('/api/auth/login'), {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email: cleanEmail, password })
              }).then(r => r.json()).catch(() => null);
              if (relayLogin?.success && relayLogin?.session?.access_token && relayLogin?.session?.refresh_token) {
                await supabase.auth.setSession({
                  access_token: relayLogin.session.access_token,
                  refresh_token: relayLogin.session.refresh_token
                }).catch(() => {});
                signInRes = { data: { user: relayLogin.user, session: relayLogin.session }, error: null };
              }
            }

            if (!signInRes?.error && signInRes?.data?.user) {
              const activeUserId = signInRes.data.user.id;

              // Reactivate account on server and refresh profile
              try {
                const { authFetch } = await import('@/lib/apiAuth');
                await authFetch('/api/auth/reactivate-user', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    userId: activeUserId,
                    email: cleanEmail,
                    fullName: cleanName,
                    phone: cleanPhone,
                    referralCode: cleanRefCode
                  })
                });
              } catch {}

              // Track referral if referral code used
              if (cleanRefCode) {
                try {
                  await fetch(getApiUrl('/api/referrals/track-signup'), {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      referrerCode: cleanRefCode,
                      referredId: activeUserId,
                      referredName: cleanName,
                      referredEmail: cleanEmail,
                      referredPhone: cleanPhone
                    })
                  });
                  localStorage.removeItem('scholar_ref_code');
                } catch {}
              }

              navigate('/onboarding');
              return;
            } else {
              setError("An account with this email already exists in our system. Please Sign In below or click 'Forgot Password' to access your account.");
            }
          } catch {
            setError("An account with this email already exists. Please proceed to the Sign In page.");
          }
        } else if (signUpError?.code === 'SUPABASE_PROJECT_PAUSED_OR_UNREACHABLE' || lowerErr.includes('paused due to inactivity')) {
          setError(signUpError.message);
        } else if (isNetErr(signUpError)) {
          setError("Unable to reach the authentication server cleanly. Please check your internet connection and try again.");
        } else {
          setError(signUpError.message);
        }
      } else {
        const newUserId = data?.user?.id;

        // 1. Direct profile update if user session or ID exists
        if (newUserId) {
          let matchedReferrerId: string | null = null;
          if (cleanRefCode) {
            try {
              const { data: refProf } = await supabase
                .from('profiles')
                .select('id')
                .ilike('referral_code', cleanRefCode.trim())
                .maybeSingle();
              if (refProf?.id) matchedReferrerId = refProf.id;
            } catch {}
          }

          try {
            const updatePayload: any = {
              phone: cleanPhone,
              full_name: cleanName,
              referral_code: `SR-${cleanName.substring(0, 4).toUpperCase()}-${newUserId.substring(0, 4).toUpperCase()}`
            };
            if (matchedReferrerId) {
              updatePayload.referred_by = matchedReferrerId;
            }
            if (cleanRefCode) {
              updatePayload.referral_code_used = cleanRefCode;
            }
            await supabase.from('profiles').update(updatePayload).eq('id', newUserId);
          } catch {}

          // 2. Insert into Supabase referrals table if matched
          if (matchedReferrerId) {
            try {
              await supabase.from('referrals').upsert({
                referrer_id: matchedReferrerId,
                referred_id: newUserId,
                converted: false
              });
            } catch {}
          }
        }

        // 3. Track Referral in Backend System if a referral code was applied
        if (cleanRefCode) {
          try {
            await fetch(getApiUrl('/api/referrals/track-signup'), {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                referrerCode: cleanRefCode,
                referredId: newUserId || `student_${Date.now()}`,
                referredName: cleanName,
                referredEmail: cleanEmail,
                referredPhone: cleanPhone
              })
            });
            // Clear local cached ref after successful registration
            localStorage.removeItem('scholar_ref_code');
          } catch (refErr) {
            console.warn('Referral tracking network notice:', refErr);
          }
        }

        // Automatically dispatch welcome email via SMTP in background
        sendWelcomeEmail(cleanEmail, cleanName).catch(e => console.warn('Welcome email error:', e));

        // If session was returned right away
        if (data.session) {
          navigate('/onboarding');
        } else {
          navigate('/login?verify=true');
        }
      }
    } catch (err: any) {
      const lower = String(err?.message || '').toLowerCase();
      if (lower.includes('failed to fetch') || lower.includes('network') || lower.includes('unreachable')) {
        setError("Unable to reach the authentication server cleanly. Please check your internet connection and try again.");
      } else {
        setError(err.message || "Failed to create account. Please try again.");
      }
    }
    setLoading(false);
  };

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      {/* Left Panel (Hidden on mobile) */}
      <div className="hidden lg:flex flex-col justify-center flex-1 p-12 border-r border-border bg-card/30">
        <Link to="/" className="flex items-center gap-2 text-2xl font-bold font-display mb-12">
          <img src="/scholar.jpg" alt="Scholars Resort Logo" className="h-8 w-8 rounded-md object-cover" />
          <span>Scholars Resort</span>
        </Link>
        
        <div className="inline-flex items-center rounded-full bg-primary/10 px-3 py-1 text-sm font-semibold text-primary mb-4 w-max">
          ⭐ Join Thousands of Future Scholars
        </div>
        
        <h1 className="text-5xl font-display font-bold leading-tight mb-6">
          Your Journey to<br/>
          <span className="text-primary">JAMB Success</span><br/>
          Starts Here!
        </h1>
        <p className="text-lg text-muted-foreground mb-12 max-w-md">
          Create your account and get access to thousands of past questions, full CBT exams, AI tutor, and personalized performance tracking.
        </p>

        <div className="mt-auto pt-12 border-t border-border flex gap-4 text-sm font-medium text-muted-foreground">
          <div className="flex items-center gap-2">
            <Shield className="text-green-500 h-4 w-4" /> 100% Secure
          </div>
          <div className="flex items-center gap-2">
            <Lock className="text-slate-500 h-4 w-4" /> Your data is protected
          </div>
        </div>
      </div>

      {/* Right Panel (Signup Form) */}
      <div className="flex-1 flex flex-col justify-center items-center p-6 sm:p-8 bg-background overflow-y-auto">
        <div className="w-full max-w-md my-auto py-8">
          <Card className="border-border shadow-lg">
            <CardHeader className="text-center space-y-2 mb-1">
              <CardTitle className="text-2xl font-display">Create Your Account</CardTitle>
              <CardDescription>
                Join Scholars Resort and start preparing for JAMB the smart way.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {error && (
                <div className="bg-destructive/15 text-destructive p-3 rounded-md text-sm">
                  {error}
                </div>
              )}

              <form onSubmit={handleSignup} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="fullName">Full Name</Label>
                  <div className="relative">
                    <User className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input 
                      id="fullName"
                      placeholder="e.g. John Doe"
                      className="pl-10"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="email">Email Address</Label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input 
                      id="email"
                      type="email" 
                      placeholder="Enter your email" 
                      className="pl-10"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="phone">Phone / WhatsApp Number</Label>
                    <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full">
                      For Cash Prizes & Airtime
                    </span>
                  </div>
                  <div className="relative">
                    <Phone className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input 
                      id="phone"
                      type="tel" 
                      placeholder="e.g. 08012345678 or 090..." 
                      className="pl-10"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      required
                    />
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    Required for monthly cash prize (₦5,000, ₦3,000, ₦1,000) & airtime transfers when you rank top 3 on the leaderboard.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="password">Password</Label>
                    <div className="relative">
                      <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                      <Input 
                        id="password"
                        type={showPassword ? "text" : "password"} 
                        placeholder="Password" 
                        className="pl-10 pr-10"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        required
                        minLength={6}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="confirmPassword">Confirm Password</Label>
                    <div className="relative">
                      <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                      <Input 
                        id="confirmPassword"
                        type={showPassword ? "text" : "password"} 
                        placeholder="Confirm" 
                        className="pl-10"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        required
                        minLength={6}
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="referralCode" className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Gift className="w-3.5 h-3.5 text-primary" />
                      Referral / Ambassador Code (Optional)
                    </Label>
                    {referralCode && (
                      <span className="text-[11px] font-semibold text-primary bg-primary/10 px-2 py-0.5 rounded-full flex items-center gap-1">
                        <Sparkles className="w-3 h-3" /> Code Applied
                      </span>
                    )}
                  </div>
                  <Input 
                    id="referralCode"
                    placeholder="e.g. SR-JOH-1234" 
                    className="font-mono text-sm uppercase tracking-wider"
                    value={referralCode}
                    onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
                  />
                  <p className="text-[11px] text-muted-foreground">
                    If a friend or ambassador invited you, their code will link your account to their referral rewards.
                  </p>
                </div>

                <Button 
                  type="submit" 
                  className="w-full bg-primary hover:bg-primary/90 text-primary-foreground font-bold shadow-md h-11 mt-2" 
                  disabled={loading}
                >
                  {loading ? "Creating Account..." : "Create Student Account"}
                </Button>
              </form>
            </CardContent>
            <CardFooter className="flex flex-col space-y-4 text-center border-t border-border pt-4">
              <div className="text-sm text-muted-foreground">
                Already have an account?{' '}
                <Link to="/login" className="text-primary font-semibold hover:underline">
                  Log in here
                </Link>
              </div>
            </CardFooter>
          </Card>
        </div>
      </div>
    </div>
  );
};

export default Signup;
