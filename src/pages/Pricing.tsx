import { useState, useEffect } from 'react';
import { useNavigate, Link, useSearchParams } from 'react-router-dom';
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from '@/components/ui/card';
import {
  Check, ShieldCheck, CloudUpload, Loader2, Banknote,
  LogIn, UserPlus, CheckCircle2, Tag, Gift, Sparkles, X,
  Laptop, Tablet, Smartphone
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/lib/supabase';
import { toast } from 'sonner';
import { authFetch, getApiUrl } from '@/lib/apiAuth';
import {
  DEVICE_MODE_META,
  type DeviceMode,
  detectHardwareDeviceMode,
  getStoredDeviceMode,
  normalizeDeviceMode,
  setStoredDeviceMode,
} from '@/utils/deviceMode';

const Pricing = () => {
  const { user, profile, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [selectedPlan, setSelectedPlan] = useState<'lifetime' | 'yearly'>('lifetime');
  const [isUploading, setIsUploading] = useState(false);
  const [uploadSuccess, setUploadSuccess] = useState(false);
  const [searchParams] = useSearchParams();
  const studentId = searchParams.get('student_id');
  const [studentName, setStudentName] = useState<string | null>(null);
  const [selectedDeviceMode, setSelectedDeviceMode] = useState<DeviceMode>(() => {
    const paramMode = normalizeDeviceMode(searchParams.get('device'));
    return paramMode || getStoredDeviceMode() || detectHardwareDeviceMode();
  });

  useEffect(() => {
    const paramMode = normalizeDeviceMode(searchParams.get('device'));
    if (paramMode) {
      setSelectedDeviceMode(paramMode);
      setStoredDeviceMode(paramMode);
    }
  }, [searchParams]);

  const handleSelectDeviceMode = (mode: DeviceMode) => {
    setSelectedDeviceMode(mode);
    setStoredDeviceMode(mode);
  };

  // Fetch target student name (if paying on behalf of someone else)
  useEffect(() => {
    if (studentId) {
      supabase
        .from('profiles')
        .select('full_name')
        .eq('id', studentId)
        .maybeSingle()
        .then(({ data }) => {
          if (data) setStudentName(data.full_name);
        });
    }
  }, [studentId]);

  // Auto-redirect paid users away from pricing page
  useEffect(() => {
    if (profile?.has_paid && profile.role !== 'admin') {
      toast.success('Payment verified! Welcome to Scholars Resort.');
      navigate('/dashboard');
    }
  }, [profile, navigate]);

  const [dynamicPricing, setDynamicPricing] = useState({
    price: 3000,
    originalPrice: 5000,
    planName: 'One-Time Full Access',
    planDescription: 'Lifetime Full Exam Access',
    badge: '₦3,000 One-Time Lifetime Fee',
    bankName: 'Moniepoint MCB',
    accountNumber: '9032517376',
    accountName: 'Olamide Olanrewaju Abdulmuiz',
    earlyBirdEnabled: true,
    earlyBirdPrice: 500,
    earlyBirdLimit: 20,
    earlyBirdLabel: 'First 20 Scholars Launch Promo',
    paidUsersCount: 0,
    earlyBirdActive: true,
    slotsRemaining: 20,
    effectivePrice: 500,
  });

  // Load live pricing + First-N early-bird slot status and subscribe to real-time changes
  useEffect(() => {
    const fetchPricingConfig = async () => {
      let appliedFromServer = false;
      try {
        const res = await fetch(getApiUrl('/api/pricing/status'));
        if (res.ok) {
          const json = await res.json();
          if (json?.success && json.pricing) {
            appliedFromServer = true;
            setDynamicPricing((prev) => ({
              ...prev,
              ...json.pricing,
              price: Number(json.pricing.price ?? prev.price),
              earlyBirdPrice: Number(json.pricing.earlyBirdPrice ?? prev.earlyBirdPrice),
              earlyBirdLimit: Number(json.pricing.earlyBirdLimit ?? prev.earlyBirdLimit),
              paidUsersCount: Number(json.pricing.paidUsersCount ?? 0),
              earlyBirdActive: Boolean(json.pricing.earlyBirdActive),
              slotsRemaining: Number(json.pricing.slotsRemaining ?? 0),
              effectivePrice: Number(json.pricing.effectivePrice ?? prev.price),
            }));
          }
        }
      } catch (err) {
        console.warn('Pricing status API notice, using Supabase fallback:', err);
      }

      if (!appliedFromServer) {
        try {
          const [{ data }, { count: paidCount }] = await Promise.all([
            supabase
              .from('admin_settings')
              .select('setting_value')
              .eq('setting_key', 'platform_pricing')
              .maybeSingle(),
            supabase
              .from('profiles')
              .select('id', { count: 'exact', head: true })
              .eq('has_paid', true)
              .neq('role', 'admin'),
          ]);

          const parsed = data?.setting_value
            ? (typeof data.setting_value === 'string' ? JSON.parse(data.setting_value) : data.setting_value)
            : {};

          const regularPrice = Number(parsed.price) || 3000;
          const earlyBirdEnabled = parsed.earlyBirdEnabled !== undefined ? Boolean(parsed.earlyBirdEnabled) : true;
          const earlyBirdPrice = Number(parsed.earlyBirdPrice ?? 500);
          const earlyBirdLimit = Math.max(1, Number(parsed.earlyBirdLimit ?? 20));
          const countVal = Number(paidCount || 0);
          const earlyBirdActive = earlyBirdEnabled && countVal < earlyBirdLimit;
          const slotsRemaining = earlyBirdEnabled ? Math.max(0, earlyBirdLimit - countVal) : 0;

          setDynamicPricing((prev) => ({
            ...prev,
            ...parsed,
            price: regularPrice,
            earlyBirdEnabled,
            earlyBirdPrice,
            earlyBirdLimit,
            earlyBirdLabel: parsed.earlyBirdLabel || prev.earlyBirdLabel,
            paidUsersCount: countVal,
            earlyBirdActive,
            slotsRemaining,
            effectivePrice: earlyBirdActive ? earlyBirdPrice : regularPrice,
            bankName: parsed.bankName || prev.bankName,
            accountNumber: parsed.accountNumber || prev.accountNumber,
            accountName: parsed.accountName || prev.accountName,
            badge: parsed.badge || `₦${regularPrice.toLocaleString()} One-Time Lifetime Fee`
          }));
        } catch (err) {
          console.warn('Could not fetch platform pricing, using defaults:', err);
        }
      }
    };

    fetchPricingConfig();

    const channel = supabase
      .channel('realtime_platform_pricing')
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'admin_settings',
        filter: 'setting_key=eq.platform_pricing'
      }, () => {
        fetchPricingConfig();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  const [promoInput, setPromoInput] = useState('');
  const [validatingPromo, setValidatingPromo] = useState(false);
  const [appliedPromo, setAppliedPromo] = useState<{
    code: string;
    discountType: 'percentage' | 'fixed';
    discountValue: number;
    discountAmount: number;
    finalPrice: number;
    isFullScholarship: boolean;
  } | null>(null);
  const [claimingScholarship, setClaimingScholarship] = useState(false);

  const basePrice = dynamicPricing.earlyBirdActive ? dynamicPricing.earlyBirdPrice : dynamicPricing.price;
  const currentPrice = appliedPromo ? appliedPromo.finalPrice : basePrice;

  const handleApplyPromo = async () => {
    const cleanCode = promoInput.trim().toUpperCase();
    if (!cleanCode) {
      toast.error('Please enter a discount or scholarship code.');
      return;
    }

    setValidatingPromo(true);
    try {
      // 1. Check discount_codes table
      const { data: codeRow } = await supabase
        .from('discount_codes')
        .select('*')
        .eq('code', cleanCode)
        .maybeSingle();

      if (codeRow) {
        if (codeRow.max_uses && (codeRow.current_uses || 0) >= codeRow.max_uses) {
          toast.error('This scholarship or discount code has reached its maximum usage limit.');
          return;
        }

        const isPercentage = codeRow.discount_type === 'percentage';
        const discountAmount = isPercentage 
          ? Math.round((basePrice * (codeRow.discount_value || 0)) / 100)
          : Math.min(basePrice, (codeRow.discount_value || 0));
        const finalPrice = Math.max(0, basePrice - discountAmount);
        const isFullScholarship = finalPrice === 0;

        setAppliedPromo({
          code: cleanCode,
          discountType: codeRow.discount_type || 'percentage',
          discountValue: codeRow.discount_value,
          discountAmount,
          finalPrice,
          isFullScholarship
        });

        toast.success(isFullScholarship ? '🎉 100% Scholarship Code Verified!' : `Discount Applied! You saved ₦${discountAmount.toLocaleString()}.`);
        return;
      }

      // 2. Check if it is an active referral code
      const { data: refProfile } = await supabase
        .from('profiles')
        .select('id, full_name')
        .eq('referral_code', cleanCode)
        .maybeSingle();

      if (refProfile) {
        const discountAmount = Math.round((basePrice * 15) / 100);
        const finalPrice = basePrice - discountAmount;
        setAppliedPromo({
          code: cleanCode,
          discountType: 'percentage',
          discountValue: 15,
          discountAmount,
          finalPrice,
          isFullScholarship: false
        });
        toast.success(`Referral code from ${refProfile.full_name || 'Advocate'} applied! 15% discount granted.`);
        return;
      }

      toast.error('Invalid discount or scholarship code. Please verify the code and try again.');
    } catch (err: any) {
      toast.error('Failed to validate code: ' + err.message);
    } finally {
      setValidatingPromo(false);
    }
  };

  const handleClaimScholarship = async () => {
    if (!user) {
      toast.error('Please sign in or create an account first to activate your scholarship.');
      navigate(`/login?from=${encodeURIComponent('/pricing')}`);
      return;
    }

    setClaimingScholarship(true);
    try {
      setStoredDeviceMode(selectedDeviceMode);
      await supabase.auth.updateUser({
        data: { preferred_device_mode: selectedDeviceMode }
      }).catch(() => {});

      const res = await authFetch('/api/scholarships/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: user.id,
          email: user.email,
          promoCode: appliedPromo?.code,
          deviceMode: selectedDeviceMode
        })
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || 'Could not verify scholarship code on server.');
      }

      toast.success(`Congratulations! 100% Scholarship access activated for ${DEVICE_MODE_META[selectedDeviceMode].shortLabel} (1 account).`);
      navigate('/dashboard');
    } catch (err: any) {
      toast.error('Could not activate scholarship: ' + err.message);
    } finally {
      setClaimingScholarship(false);
    }
  };

  const [acceptedTerms, setAcceptedTerms] = useState(false);

  const handleManualUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!acceptedTerms) {
      toast.error('Please accept the payment terms & conditions before uploading your receipt.');
      return;
    }
    // ── 1. Guard: auth must be fully resolved ──────────────────────────────
    if (authLoading) {
      toast.info('Please wait while we verify your session...');
      return;
    }

    // ── 2. Guard: must be logged in ────────────────────────────────────────
    if (!user) {
      toast.error('Please log in first to upload your receipt.');
      // Navigate to login with a redirect back to pricing (preserving student_id)
      const returnPath = studentId ? `/pricing?student_id=${studentId}` : '/pricing';
      navigate(`/login?from=${encodeURIComponent(returnPath)}`);
      return;
    }

    const file = e.target.files?.[0];
    if (!file) return;

    // ── 3. Validate file ────────────────────────────────────────────────────
    if (file.size > 5 * 1024 * 1024) {
      toast.error('File is too large. Max size is 5MB.');
      return;
    }

    setIsUploading(true);

    try {
      // ── 4. Upload to Supabase Storage ─────────────────────────────────────
      const fileExt = file.name.split('.').pop();
      const fileName = `${user.id}-${Date.now()}.${fileExt}`;
      const filePath = `receipts/${fileName}`;

      let receiptUrl = '';
      try {
        const { error: uploadError } = await supabase.storage
          .from('materials')
          .upload(filePath, file, { upsert: true });

        if (!uploadError) {
          const { data: urlData } = supabase.storage.from('materials').getPublicUrl(filePath);
          receiptUrl = urlData.publicUrl;
        } else {
          console.warn('[Storage] materials upload error, trying fallback:', uploadError.message);
          const { error: fallbackError } = await supabase.storage
            .from('study-materials')
            .upload(filePath, file, { upsert: true });
          if (!fallbackError) {
            const { data: urlData } = supabase.storage.from('study-materials').getPublicUrl(filePath);
            receiptUrl = urlData.publicUrl;
          }
        }
      } catch (storageErr) {
        console.warn('Storage bucket upload notice:', storageErr);
      }

      // If storage upload failed or returned empty, read as Data URL
      if (!receiptUrl) {
        receiptUrl = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(reader.result as string || '');
          reader.onerror = () => resolve('');
          reader.readAsDataURL(file);
        });
      }

      // ── 5. Ensure profile row exists to prevent foreign key constraint errors ──
      const targetUserId = studentId || user.id;
      const studentName = user.user_metadata?.full_name || user.email?.split('@')[0] || 'Scholar Student';
      const studentEmail = user.email || '';

      const { data: existingProfile } = await supabase.from('profiles').select('id').eq('id', targetUserId).maybeSingle();
      if (!existingProfile) {
        await supabase.from('profiles').upsert({
          id: targetUserId,
          full_name: studentName,
          email: studentEmail,
          role: 'student',
          has_paid: false
        });
      }

      // ── 6. Insert payment record adaptively ─────────────────────────────────
      let savedToDb = false;
      try {
        // Safe insert using schema-compatible core fields
        const { error: dbError } = await supabase.from('manual_payments').insert({
          user_id: targetUserId,
          amount: currentPrice,
          proof_image_url: receiptUrl,
          status: 'pending'
        });
        if (!dbError) {
          savedToDb = true;
        } else {
          console.warn('[manual_payments insert notice]:', dbError.message);
        }
      } catch (dbEx) {
        console.warn('[manual_payments exception]:', dbEx);
      }

      // ── 7. Persist chosen device mode on user account & submit payment record ──
      setStoredDeviceMode(selectedDeviceMode);
      await supabase.auth.updateUser({
        data: { preferred_device_mode: selectedDeviceMode }
      }).catch(() => {});

      const deviceTag = `[Device Mode: ${DEVICE_MODE_META[selectedDeviceMode].shortLabel.toUpperCase()} — 1 Account / 1 Device]`;
      const baseNote = appliedPromo
        ? `Promo: ${appliedPromo.code} (Base: ₦${basePrice}, Paid: ₦${currentPrice})`
        : dynamicPricing.earlyBirdActive
        ? `${dynamicPricing.earlyBirdLabel} (Slot ${dynamicPricing.paidUsersCount + 1}/${dynamicPricing.earlyBirdLimit})`
        : 'Direct bank transfer upload';

      try {
        await authFetch('/api/manual-payments/submit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            userId: targetUserId,
            userEmail: studentEmail,
            userName: studentName,
            amount: currentPrice,
            proofUrl: receiptUrl,
            planId: selectedPlan,
            deviceMode: selectedDeviceMode,
            promoCode: appliedPromo?.code || (dynamicPricing.earlyBirdActive ? 'EARLYBIRD_FIRST_20' : null),
            notes: `${baseNote} · ${deviceTag}`
          }),
        });
      } catch (apiErr) {
        console.warn('Backend payment submission notice:', apiErr);
      }

      setUploadSuccess(true);
      toast.success('Payment receipt submitted successfully! Your account will be activated within 24 hours upon verification.', {
        duration: 8000,
      });
    } catch (err: any) {
      toast.error(err.message || 'Upload failed. Please try again.');
    } finally {
      setIsUploading(false);
      // Reset file input
      e.target.value = '';
    }
  };

  // Determine auth state for UI decisions
  const isLoggedIn = !!user;
  const isAuthReady = !authLoading;

  return (
    <div className="min-h-screen bg-background flex flex-col items-center justify-center p-4 py-12">
      <div className="w-full max-w-5xl grid lg:grid-cols-2 gap-10 items-start">

        {/* Left: Features list */}
        <div className="space-y-6 lg:sticky lg:top-8">
          <Link to="/" className="text-primary font-bold text-xl inline-flex items-center gap-2 mb-4 hover:underline">
            ← Back
          </Link>
          <h1 className="text-4xl md:text-5xl font-display font-bold leading-tight">
            {studentName ? `Activate ${studentName}'s Account.` : 'Unlock Your Full Potential.'}
          </h1>
          <p className="text-lg text-muted-foreground">
            {studentName
              ? `Get ${studentName} full access to the most advanced JAMB CBT prep platform in Nigeria.`
              : 'Get access to the most advanced JAMB CBT prep platform in Nigeria. No free tiers, just serious preparation.'}
          </p>
          <ul className="space-y-4 mt-8">
            {[
              'Unlimited standard CBT exams',
              'Unlimited practice questions',
              'Advanced weakness targeting',
              'Performance analytics',
              'Access to weekly mock tournaments',
              'Offline app capability',
              'AI Tutor & Study Planner',
            ].map((feature, i) => (
              <li key={i} className="flex items-center gap-3 text-lg font-medium">
                <div className="w-8 h-8 rounded-full bg-green-500/10 flex items-center justify-center shrink-0">
                  <Check className="text-green-500 w-5 h-5" />
                </div>
                <span>{feature}</span>
              </li>
            ))}
          </ul>

          {/* Auth status banner */}
          {isAuthReady && !isLoggedIn && (
            <div className="mt-6 p-5 rounded-2xl border-2 border-amber-500/50 bg-amber-500/10 flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <LogIn className="w-6 h-6 text-amber-500 shrink-0" />
                <p className="font-extrabold text-amber-400 text-base">Login Required Before Making Payment</p>
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Please log in or register a free account first so our payment activation system can link your receipt directly to your profile.
              </p>
              <div className="flex gap-3 pt-1">
                <Link 
                  to={`/login?from=${encodeURIComponent(studentId ? `/pricing?student_id=${studentId}` : '/pricing')}`} 
                  className="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs rounded-lg inline-flex items-center gap-1.5 transition-colors"
                >
                  <LogIn className="w-3.5 h-3.5" /> Log In Now
                </Link>
                <Link 
                  to={`/signup?device=${selectedDeviceMode}`} 
                  className="px-4 py-2 border border-amber-500/40 text-amber-400 hover:bg-amber-500/10 font-bold text-xs rounded-lg inline-flex items-center gap-1.5 transition-colors"
                >
                  <UserPlus className="w-3.5 h-3.5" /> Register Free
                </Link>
              </div>
            </div>
          )}
          {isAuthReady && isLoggedIn && (
            <div className="mt-4 p-4 rounded-xl border border-green-500/40 bg-green-500/10 flex items-center gap-3">
              <CheckCircle2 className="w-5 h-5 text-green-500 shrink-0" />
              <p className="text-sm text-green-400 font-medium">
                Logged in as <strong className="text-white">{profile?.full_name || user?.email}</strong>. You are ready to make payment and upload your receipt!
              </p>
            </div>
          )}
        </div>

        {/* Right: Payment card */}
        <div className="space-y-6">

          {/* Plan Selector */}
          <Card className="border-border shadow-2xl bg-card relative overflow-hidden">
            <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-primary to-blue-600" />
            <CardHeader className="text-center pt-8">
              <CardTitle className="text-3xl font-display">{dynamicPricing.planName}</CardTitle>
              <CardDescription className="text-base mt-2">{dynamicPricing.planDescription}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {dynamicPricing.earlyBirdActive && !appliedPromo?.isFullScholarship && (
                <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-2 text-left">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-500 flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5" /> {dynamicPricing.earlyBirdLabel}
                    </span>
                    <span className="text-xs font-mono font-bold text-emerald-400">
                      {dynamicPricing.slotsRemaining} / {dynamicPricing.earlyBirdLimit} slots left
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-emerald-950/60 overflow-hidden">
                    <div
                      className="h-full bg-emerald-500 transition-all duration-500"
                      style={{ width: `${Math.min(100, Math.round((dynamicPricing.paidUsersCount / Math.max(1, dynamicPricing.earlyBirdLimit)) * 100))}%` }}
                    />
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    First {dynamicPricing.earlyBirdLimit} scholars unlock lifetime UTME prep for just <strong>₦{dynamicPricing.earlyBirdPrice.toLocaleString()}</strong> instead of ₦{dynamicPricing.price.toLocaleString()}.
                  </p>
                </div>
              )}

              <div className="p-6 border-2 border-primary bg-primary/5 rounded-2xl text-center space-y-2">
                <div className="inline-block px-3 py-1 rounded-md text-xs font-bold bg-primary text-primary-foreground mb-2">
                  {appliedPromo?.isFullScholarship
                    ? '100% Scholarship Granted'
                    : appliedPromo
                    ? `Discounted: ₦${currentPrice.toLocaleString()}`
                    : dynamicPricing.earlyBirdActive
                    ? `Early-Bird Offer · ${dynamicPricing.slotsRemaining} Slots Left`
                    : dynamicPricing.badge}
                </div>
                <div className="flex items-center justify-center gap-3">
                  {((appliedPromo && appliedPromo.discountAmount > 0) || dynamicPricing.earlyBirdActive) && (
                    <span className="text-2xl line-through text-muted-foreground font-bold">
                      ₦{(appliedPromo ? basePrice : dynamicPricing.price).toLocaleString()}
                    </span>
                  )}
                  <div className="text-4xl font-extrabold font-display text-primary">
                    {appliedPromo?.isFullScholarship ? 'FREE (₦0)' : `₦${currentPrice.toLocaleString()}`}
                  </div>
                </div>
                <p className="text-sm font-semibold text-foreground">Full Unlimited UTME/JAMB Access</p>
                <p className="text-xs text-muted-foreground">No recurring fees, no hidden charges. Practice indefinitely with AI tools & live CBT.</p>
              </div>

              {/* Promo / Scholarship Code Box */}
              <div className="bg-muted/40 border border-border p-4 rounded-xl space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-foreground flex items-center gap-1.5">
                    <Tag className="w-3.5 h-3.5 text-primary" /> Have a Promo or Scholarship Code?
                  </span>
                  {appliedPromo && (
                    <button 
                      type="button" 
                      onClick={() => { setAppliedPromo(null); setPromoInput(''); }}
                      className="text-xs text-red-400 hover:underline flex items-center gap-1"
                    >
                      <X className="w-3 h-3" /> Remove
                    </button>
                  )}
                </div>

                {!appliedPromo ? (
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={promoInput}
                      onChange={(e) => setPromoInput(e.target.value)}
                      placeholder="e.g. SCHOLAR100 or DISCOUNT50"
                      className="flex-1 bg-background border border-border px-3 py-1.5 text-xs rounded-lg uppercase font-mono tracking-wider focus:ring-1 focus:ring-primary outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleApplyPromo}
                      disabled={validatingPromo || !promoInput.trim()}
                      className="px-3 py-1.5 bg-primary text-primary-foreground text-xs font-bold rounded-lg hover:bg-primary/90 disabled:opacity-50 transition-colors flex items-center gap-1 shrink-0"
                    >
                      {validatingPromo ? <Loader2 className="w-3 h-3 animate-spin" /> : 'Apply'}
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center justify-between p-2.5 bg-green-500/10 border border-green-500/30 rounded-lg text-xs">
                    <div className="flex items-center gap-2">
                      <Gift className="w-4 h-4 text-green-500 shrink-0" />
                      <span className="font-bold text-green-500">
                        Code "{appliedPromo.code}" Applied: {appliedPromo.isFullScholarship ? '100% Free Scholarship' : `Saved ₦${appliedPromo.discountAmount.toLocaleString()}`}
                      </span>
                    </div>
                    <span className="font-mono font-bold text-green-400">
                      {appliedPromo.isFullScholarship ? 'FREE' : `-₦${appliedPromo.discountAmount.toLocaleString()}`}
                    </span>
                  </div>
                )}
              </div>
            </CardContent>
            <CardFooter className="border-t border-border pt-4">
              <div className="flex items-center justify-center gap-2 text-xs text-muted-foreground font-medium w-full">
                <ShieldCheck className="w-4 h-4 text-green-500" />
                <span>Payments are encrypted and 100% secure</span>
              </div>
            </CardFooter>
          </Card>

          {/* Bank Transfer + Upload Card */}
          <Card className="bg-card text-card-foreground border-border shadow-xl overflow-hidden w-full">
            <CardHeader className="bg-muted/40 pb-5 text-center border-b border-border">
              <CardTitle className="text-2xl font-bold font-display text-foreground">Complete Your Payment</CardTitle>
              <CardDescription className="text-muted-foreground text-sm">
                Plan: <strong className="text-foreground font-bold">{dynamicPricing.planName}</strong> · Paired Mode: <strong className="text-primary font-bold">{DEVICE_MODE_META[selectedDeviceMode].shortLabel}</strong>
              </CardDescription>
            </CardHeader>

            <CardContent className="p-4 sm:p-6 space-y-6">
              {/* Primary Device Choice Before Payment (1 Account / 1 Device Lock) */}
              <div className="space-y-3 p-4 rounded-2xl border border-border bg-muted/30">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-foreground">
                    1. Select Your Primary Device (1 Account Lock)
                  </span>
                  <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                    Desktop / System Recommended
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5" role="radiogroup" aria-label="Select payment device mode">
                  {(['desktop', 'tablet', 'phone'] as DeviceMode[]).map((modeKey) => {
                    const meta = DEVICE_MODE_META[modeKey];
                    const isSelected = selectedDeviceMode === modeKey;
                    const Icon = modeKey === 'desktop' ? Laptop : modeKey === 'tablet' ? Tablet : Smartphone;
                    return (
                      <button
                        key={modeKey}
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        onClick={() => handleSelectDeviceMode(modeKey)}
                        className={`p-3 rounded-xl border-2 text-left transition-all flex flex-col gap-1.5 min-h-[72px] ${
                          isSelected
                            ? 'border-primary bg-primary/10 ring-1 ring-primary'
                            : 'border-border bg-background hover:border-primary/40'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-foreground">
                            <Icon className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
                            {modeKey === 'desktop' ? 'Desktop / PC' : modeKey === 'tablet' ? 'Tablet' : 'Phone'}
                          </span>
                          {meta.recommended && (
                            <span className="text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                              Best
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] text-muted-foreground leading-snug">
                          {modeKey === 'desktop' ? 'Full 8-key CBT' : modeKey === 'tablet' ? 'Large touch UI' : '1-Phone mobile lock'}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <p className="text-[11px] text-muted-foreground leading-relaxed">
                  Paying for <strong className="text-foreground">{DEVICE_MODE_META[selectedDeviceMode].label}</strong> binds this single account strictly to <strong className="text-foreground">1 device</strong> in {DEVICE_MODE_META[selectedDeviceMode].shortLabel}. Desktop / Laptop is recommended for authentic JAMB hall shortcuts.
                </p>
              </div>
              {appliedPromo?.isFullScholarship ? (
                /* 100% Free Scholarship Direct Activation Block */
                <div className="bg-gradient-to-br from-green-500/10 via-emerald-500/10 to-teal-500/10 border-2 border-green-500/40 p-6 rounded-2xl text-center space-y-4 shadow-xl">
                  <div className="w-14 h-14 bg-green-500/20 text-green-500 rounded-full flex items-center justify-center mx-auto ring-8 ring-green-500/10">
                    <Sparkles className="w-7 h-7 animate-pulse" />
                  </div>
                  <div className="space-y-1.5">
                    <h4 className="text-xl font-bold text-foreground">100% Scholarship Verified!</h4>
                    <p className="text-sm text-green-400 font-semibold">
                      Scholarship Code "{appliedPromo.code}" Confirmed
                    </p>
                    <p className="text-xs text-muted-foreground max-w-md mx-auto leading-relaxed">
                      Your tuition is 100% sponsored. You do not need to make any bank transfer or submit a receipt. Activate your account instantly below.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleClaimScholarship}
                    disabled={claimingScholarship}
                    className="w-full py-3.5 px-6 bg-green-600 hover:bg-green-500 active:scale-[0.99] text-white font-extrabold rounded-xl shadow-lg transition-all flex items-center justify-center gap-2 text-base cursor-pointer disabled:opacity-50"
                  >
                    {claimingScholarship ? <Loader2 className="w-5 h-5 animate-spin" /> : <Gift className="w-5 h-5" />}
                    {claimingScholarship ? 'Activating Your Scholarship...' : 'Activate Free Lifetime Access Now'}
                  </button>
                  <p className="text-[11px] text-muted-foreground">
                    Instant access to all JAMB subjects, past questions, mock exams, and AI study tutor.
                  </p>
                </div>
              ) : (
                <>
                  {/* Bank details */}
                  <div className="bg-primary/5 border border-primary/20 p-5 rounded-2xl flex items-start gap-4">
                    <div className="bg-primary/10 p-3 rounded-xl shrink-0">
                      <Banknote className="w-6 h-6 text-primary" />
                    </div>
                    <div className="flex-1 space-y-2">
                      <h4 className="font-bold text-foreground text-base">Bank Transfer Details</h4>
                      <p className="text-sm text-muted-foreground">
                        Transfer <strong className="text-primary font-bold">₦{currentPrice.toLocaleString()}</strong> to the official account below {appliedPromo ? `(Discount code ${appliedPromo.code} applied)` : ''}.
                      </p>
                      <div className="mt-3 space-y-2 bg-background p-4 rounded-xl border border-border shadow-inner">
                        {[
                          { label: 'Bank Name', value: dynamicPricing.bankName },
                          { label: 'Account Number', value: dynamicPricing.accountNumber },
                          { label: 'Account Name', value: dynamicPricing.accountName },
                        ].map(({ label, value }) => (
                          <div key={label} className="flex justify-between items-center text-sm">
                            <span className="text-muted-foreground font-medium">{label}:</span>
                            <span className="font-mono font-bold text-foreground text-base">{value}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Mandatory Payment Terms Agreement */}
                  <div className="p-4 rounded-xl border border-amber-500/30 bg-amber-500/10 space-y-3">
                    <p className="text-xs font-bold text-amber-600 dark:text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4" /> Mandatory Payment Guidelines & Terms
                    </p>
                    <ul className="text-xs text-foreground/90 space-y-1.5 list-disc pl-4 leading-relaxed">
                      <li>Transfer exact amount (<strong>₦{currentPrice.toLocaleString()}</strong>) to {dynamicPricing.bankName} <strong>{dynamicPricing.accountNumber}</strong>.</li>
                      <li>Use your registered account <strong>Name or Email</strong> in the transfer narration/memo.</li>
                      <li>Upload a clear receipt screenshot after payment. Activation takes 5-15 minutes after review.</li>
                      <li>Payments are non-refundable once account access is granted. Ensure your email is correct.</li>
                    </ul>
                    <label className="flex items-start gap-2.5 pt-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={acceptedTerms}
                        onChange={(e) => setAcceptedTerms(e.target.checked)}
                        className="mt-0.5 w-4 h-4 rounded border-border text-primary focus:ring-primary"
                      />
                      <span className="text-xs font-bold text-foreground">
                        I have read and agree to the payment instructions & non-refundable activation terms.
                      </span>
                    </label>
                  </div>
                </>
              )}

              {/* Upload Section */}
              <div className="space-y-3">
                <label className="text-sm font-bold text-foreground block">Upload Payment Receipt</label>

                {uploadSuccess ? (
                  <div className="border-2 border-green-500/40 bg-green-500/10 rounded-2xl p-6 text-center space-y-2">
                    <CheckCircle2 className="w-10 h-10 text-green-500 mx-auto" />
                    <p className="text-green-600 dark:text-green-400 font-extrabold text-lg">Receipt Submitted!</p>
                    <p className="text-muted-foreground text-xs leading-relaxed">
                      Your payment proof has been sent to admin review. You will receive activation confirmation at <strong>admitwise2@gmail.com</strong>.
                    </p>
                  </div>
                ) : (
                  <div className={`border-2 border-dashed rounded-2xl p-6 text-center transition-all relative ${
                    isLoggedIn && acceptedTerms && !isUploading
                      ? 'border-primary/50 hover:bg-primary/5 cursor-pointer bg-background'
                      : 'border-border bg-muted/20 opacity-70 cursor-not-allowed'
                  }`}>
                    <input
                      type="file"
                      accept="image/*,.pdf"
                      onChange={handleManualUpload}
                      disabled={isUploading || authLoading || !acceptedTerms}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-not-allowed"
                    />
                    {isUploading ? (
                      <>
                        <Loader2 className="w-8 h-8 text-primary mx-auto mb-2 animate-spin" />
                        <p className="text-sm text-foreground font-bold">Uploading payment receipt...</p>
                        <p className="text-xs text-muted-foreground mt-1">Please do not close this window.</p>
                      </>
                    ) : (
                      <>
                        <CloudUpload className="w-8 h-8 text-primary mx-auto mb-2" />
                        {!isLoggedIn ? (
                          <>
                            <p className="text-sm text-amber-500 font-bold">Login required before uploading</p>
                            <button
                              type="button"
                              onClick={() => navigate(`/login?from=${encodeURIComponent(studentId ? `/pricing?student_id=${studentId}` : '/pricing')}`)}
                              className="mt-3 inline-flex items-center gap-2 px-4 py-2 bg-primary text-primary-foreground text-xs font-bold rounded-xl hover:bg-primary/90 transition-colors"
                            >
                              <LogIn className="w-4 h-4" /> Login to Upload
                            </button>
                          </>
                        ) : !acceptedTerms ? (
                          <p className="text-xs text-amber-600 dark:text-amber-400 font-bold">
                            Check the agreement box above to enable receipt upload
                          </p>
                        ) : (
                          <>
                            <p className="text-sm text-foreground font-bold">Click or drop payment receipt here</p>
                            <p className="text-xs text-muted-foreground mt-1">JPEG, PNG, or PDF · Max 5MB</p>
                          </>
                        )}
                      </>
                    )}
                  </div>
                )}

                {/* Login / Signup quick links for unauthenticated */}
                {!isLoggedIn && isAuthReady && (
                  <div className="flex gap-3 mt-2">
                    <Link
                      to={`/login?from=${encodeURIComponent(studentId ? `/pricing?student_id=${studentId}` : '/pricing')}`}
                      className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 border border-border rounded-xl text-sm font-semibold hover:bg-muted transition-colors"
                    >
                      <LogIn className="w-4 h-4" /> Log In
                    </Link>
                    <Link
                      to="/signup"
                      className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 bg-primary text-primary-foreground rounded-xl text-sm font-semibold hover:bg-primary/90 transition-colors"
                    >
                      <UserPlus className="w-4 h-4" /> Create Account
                    </Link>
                  </div>
                )}
              </div>

              {/* Support Contact */}
              <div className="p-4 bg-muted/40 border border-border rounded-xl text-xs text-muted-foreground space-y-1">
                <p className="font-bold text-foreground flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-primary" /> Direct Customer Support
                </p>
                <p>
                  Need assistance with your payment? Contact support directly at{' '}
                  <a href="mailto:admitwise2@gmail.com" className="text-primary font-bold hover:underline">
                    admitwise2@gmail.com
                  </a>{' '}
                  or WhatsApp <strong>09032517376</strong>.
                </p>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
};

export default Pricing;
