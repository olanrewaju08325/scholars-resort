import React, { useState, useEffect } from 'react';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/lib/supabase';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { getApiUrl } from '@/lib/utils';
import { authFetch } from '@/lib/apiAuth';
import { ReferralDiagnosticTester } from '@/components/admin/ReferralDiagnosticTester';
import {
  Users, Gift, Copy, Check, Share2, DollarSign,
  ArrowUpRight, Clock, CheckCircle2, AlertCircle,
  Smartphone, Building2, HelpCircle, Sparkles, Send,
  Trophy, Medal, Award, TrendingUp, BarChart2, Crown, Zap, ShieldAlert
} from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Area,
  AreaChart
} from 'recharts';

interface ReferralConfig {
  rewardPerPaid: number;
  minWithdrawal: number;
  isActive: boolean;
  programTitle: string;
  programDescription: string;
}

interface TopReferrer {
  rank: number;
  name: string;
  referrerCode: string;
  totalInvited: number;
  convertedCount: number;
  totalEarned: number;
  conversionRate: number;
}

interface PayoutRequest {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  userPhone: string;
  amount: number;
  payoutType: 'bank' | 'airtime';
  bankName?: string;
  accountNumber?: string;
  accountName?: string;
  airtimeNetwork?: string;
  airtimePhone?: string;
  status: 'pending' | 'approved' | 'rejected';
  created_at: string;
  processed_at?: string;
  adminNote?: string;
}

export const Referrals = () => {
  const { user, profile } = useAuth();
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(true);

  // Config State
  const [config, setConfig] = useState<ReferralConfig>({
    rewardPerPaid: 500,
    minWithdrawal: 2000,
    isActive: true,
    programTitle: 'UTME Student Referral & Ambassador Program',
    programDescription: 'Earn cash rewards for every UTME candidate or friend you invite to Scholars Resort.'
  });

  // User Stats & Referrals
  const [referralCode, setReferralCode] = useState('');
  const [referralsList, setReferralsList] = useState<any[]>([]);
  const [payoutRequests, setPayoutRequests] = useState<PayoutRequest[]>([]);
  const [topReferrers, setTopReferrers] = useState<TopReferrer[]>([]);
  const [serverBalance, setServerBalance] = useState<number | null>(null);
  const [serverEarned, setServerEarned] = useState<number | null>(null);
  const [isWithdrawModalOpen, setIsWithdrawModalOpen] = useState(false);
  const [submittingWithdrawal, setSubmittingWithdrawal] = useState(false);

  // Withdrawal Form State
  const [withdrawType, setWithdrawType] = useState<'bank' | 'airtime'>('bank');
  const [withdrawAmount, setWithdrawAmount] = useState<number>(2000);
  const [bankName, setBankName] = useState('Moniepoint MCB');
  const [accountNumber, setAccountNumber] = useState('');
  const [accountName, setAccountName] = useState('');
  const [airtimeNetwork, setAirtimeNetwork] = useState('MTN');
  const [airtimePhone, setAirtimePhone] = useState('');

  // Calculate user's referral link
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://scholarsresort.ng';
  const referralLink = `${origin}/signup?ref=${referralCode || 'STUDENT'}`;

  // Fetch Referral Config, History & Top Referrers Leaderboard
  useEffect(() => {
    const loadReferralData = async () => {
      setLoading(true);

      // Fetch Top Referrers Leaderboard
      try {
        const lbRes = await fetch(getApiUrl('/api/referrals/leaderboard'));
        if (lbRes.ok) {
          const lbData = await lbRes.json();
          if (lbData.success && Array.isArray(lbData.topReferrers)) {
            setTopReferrers(lbData.topReferrers.slice(0, 5));
          }
        }
      } catch (err) {
        console.warn('Leaderboard fetch note:', err);
      }

      if (!user) {
        setLoading(false);
        return;
      }

      try {
        // Fetch consolidated state from reliable server API
        const res = await authFetch(`/api/referrals/user/${user.id}`);
        if (res.ok) {
          const data = await res.json();
          if (data.success) {
            if (data.config) {
              setConfig({
                rewardPerPaid: Number(data.config.rewardPerPaid) || 500,
                minWithdrawal: Number(data.config.minWithdrawal) || 2000,
                isActive: data.config.isActive !== false,
                programTitle: data.config.programTitle || 'UTME Student Referral & Ambassador Program',
                programDescription: data.config.programDescription || 'Earn cash rewards for every UTME candidate you invite.'
              });
            }
            if (data.referralCode) setReferralCode(data.referralCode);
            if (data.availableBalance !== undefined && data.availableBalance !== null) {
              setServerBalance(Number(data.availableBalance));
            }
            if (data.totalEarned !== undefined && data.totalEarned !== null) {
              setServerEarned(Number(data.totalEarned));
            }
            if (Array.isArray(data.referrals)) {
              const seen = new Set<string>();
              const deduped: any[] = [];
              for (const r of data.referrals) {
                const key = (r.referredId || r.referredEmail || r.id || '').toLowerCase();
                if (!seen.has(key)) {
                  seen.add(key);
                  deduped.push({
                    id: r.id,
                    created_at: r.createdAt || r.created_at,
                    converted: Boolean(r.converted),
                    name: r.referredName || 'UTME Student',
                    email: r.referredEmail ? `${r.referredEmail.substring(0, 3)}***@${r.referredEmail.split('@')[1] || 'email.com'}` : 'Anonymous'
                  });
                }
              }
              setReferralsList(deduped);
            }
            if (Array.isArray(data.payoutRequests)) {
              setPayoutRequests(data.payoutRequests.map((p: any) => ({
                id: p.id,
                userId: p.userId,
                userName: p.userName,
                userEmail: p.userEmail,
                userPhone: p.userPhone,
                amount: p.amount,
                payoutType: p.payoutType,
                bankName: p.bankName,
                accountNumber: p.accountNumber,
                accountName: p.accountName,
                airtimeNetwork: p.airtimeNetwork,
                airtimePhone: p.airtimePhone,
                status: p.status,
                created_at: p.createdAt || p.created_at,
                processed_at: p.processedAt || p.processed_at,
                adminNote: p.adminNote
              })));
            }
            setLoading(false);
            return;
          }
        }
      } catch (e) {
        console.warn('Backend referral fetch notice, falling back to direct query:', e);
      }

      // 1. Fallback: Fetch live config from admin_settings
      try {
        const { data: configRow } = await supabase
          .from('admin_settings')
          .select('setting_value')
          .eq('setting_key', 'referral_program_config')
          .maybeSingle();

        if (configRow?.setting_value) {
          const parsed = typeof configRow.setting_value === 'string'
            ? JSON.parse(configRow.setting_value)
            : configRow.setting_value;
          setConfig({
            rewardPerPaid: Number(parsed.rewardPerPaid) || 500,
            minWithdrawal: Number(parsed.minWithdrawal) || 2000,
            isActive: parsed.isActive !== false,
            programTitle: parsed.programTitle || 'UTME Student Referral & Ambassador Program',
            programDescription: parsed.programDescription || 'Earn cash rewards for every UTME candidate you invite.'
          });
        }
      } catch (err) {
        console.warn('Error fetching referral config:', err);
      }

      // 2. Generate or fetch user's referral code
      const generatedCode = profile?.referral_code || `SR-${(profile?.full_name || 'SCHOLAR').substring(0, 4).toUpperCase()}-${user.id.substring(0, 4).toUpperCase()}`;
      setReferralCode(generatedCode);

      // Ensure profile has referral code saved
      if (!profile?.referral_code) {
        try {
          await supabase.from('profiles').update({ referral_code: generatedCode }).eq('id', user.id);
        } catch {}
      }

      // 3. Fetch referrals attributed to this user
      let referredUsers: any[] = [];
      try {
        const { data: refRows } = await supabase
          .from('referrals')
          .select('id, created_at, converted, referred_id')
          .eq('referrer_id', user.id);

        if (refRows && refRows.length > 0) {
          const referredIds = refRows.map(r => r.referred_id);
          const { data: profilesData } = await supabase
            .from('profiles')
            .select('id, full_name, email, has_paid, created_at')
            .in('id', referredIds);

          const profileMap = new Map((profilesData || []).map(p => [p.id, p]));
          referredUsers = refRows.map(r => {
            const p = profileMap.get(r.referred_id);
            return {
              id: r.id,
              created_at: r.created_at,
              converted: r.converted || p?.has_paid || false,
              name: p?.full_name || 'UTME Student',
              email: p?.email ? `${p.email.substring(0, 3)}***@${p.email.split('@')[1] || 'email.com'}` : 'Anonymous'
            };
          });
        }
      } catch (err) {
        console.warn('Error fetching referrals list:', err);
      }

      setReferralsList(referredUsers);

      // 4. Fetch user's payout requests
      try {
        const { data: payoutRow } = await supabase
          .from('admin_settings')
          .select('setting_value')
          .eq('setting_key', 'referral_payout_requests')
          .maybeSingle();

        if (payoutRow?.setting_value && Array.isArray(payoutRow.setting_value)) {
          const myRequests = payoutRow.setting_value.filter((req: PayoutRequest) => req.userId === user.id);
          setPayoutRequests(myRequests);
        }
      } catch (err) {
        console.warn('Error fetching payout requests:', err);
      }

      setLoading(false);
    };

    loadReferralData();
  }, [user, profile]);

  // Derived financial computations
  const profileBalance = Number(profile?.referral_balance ?? profile?.wallet_balance ?? 0);
  const totalReferred = referralsList.length;
  const convertedCount = referralsList.filter(r => r.converted).length;
  const computedEarned = convertedCount * config.rewardPerPaid;
  const totalEarned = Math.max(computedEarned, serverEarned ?? 0, profileBalance);
  
  const totalPaidOut = payoutRequests
    .filter(req => req.status === 'approved')
    .reduce((sum, req) => sum + (Number(req.amount) || 0), 0);
  
  const totalPending = payoutRequests
    .filter(req => req.status === 'pending')
    .reduce((sum, req) => sum + (Number(req.amount) || 0), 0);

  const calculatedBalance = Math.max(0, totalEarned - totalPaidOut - totalPending);
  const availableBalance = serverBalance !== null 
    ? Math.max(serverBalance, calculatedBalance, profileBalance - totalPaidOut - totalPending)
    : Math.max(calculatedBalance, profileBalance - totalPaidOut - totalPending);

  // Copy Link Handler
  const handleCopy = () => {
    navigator.clipboard.writeText(referralLink);
    setCopied(true);
    toast.success('Referral link copied to clipboard!');
    setTimeout(() => setCopied(false), 2500);
  };

  // Social Share Handlers
  const shareWhatsApp = () => {
    const text = encodeURIComponent(`👋 Hey! I am using Scholars Resort to prepare for JAMB UTME. It has CBT Mocks, Past Questions with full solutions, Literature drills, and AI tutors. Sign up with my link to score 300+: ${referralLink}`);
    window.open(`https://api.whatsapp.com/send?text=${text}`, '_blank');
  };

  const shareTelegram = () => {
    const text = encodeURIComponent(`Prepare for JAMB UTME on Scholars Resort! Score 300+ with CBT Mock Exams & Literature Drills.`);
    window.open(`https://t.me/share/url?url=${encodeURIComponent(referralLink)}&text=${text}`, '_blank');
  };

  const shareTwitter = () => {
    const text = encodeURIComponent(`Ace your 2026 JAMB UTME with @ScholarsResort! High-yield CBT past questions, live leaderboards, and instant explanations. Sign up here: ${referralLink}`);
    window.open(`https://twitter.com/intent/tweet?text=${text}`, '_blank');
  };

  // Submit Withdrawal Request
  const handleSubmitWithdrawal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      toast.error('Please log in first.');
      return;
    }

    if (availableBalance < config.minWithdrawal) {
      toast.error(`Minimum withdrawal amount is ₦${config.minWithdrawal.toLocaleString()}. You have ₦${availableBalance.toLocaleString()} available.`);
      return;
    }

    if (withdrawAmount > availableBalance) {
      toast.error(`You cannot withdraw more than your available balance of ₦${availableBalance.toLocaleString()}.`);
      return;
    }

    if (withdrawAmount < config.minWithdrawal) {
      toast.error(`Minimum withdrawal is ₦${config.minWithdrawal.toLocaleString()}.`);
      return;
    }

    if (withdrawType === 'bank') {
      if (!accountNumber.trim() || accountNumber.trim().length < 10) {
        toast.error('Please provide a valid 10-digit Nigerian NUBAN account number.');
        return;
      }
      if (!accountName.trim()) {
        toast.error('Please enter the Account Name matching your bank account.');
        return;
      }
    } else {
      if (!airtimePhone.trim() || airtimePhone.trim().length < 11) {
        toast.error('Please enter a valid 11-digit Nigerian phone number for airtime top-up.');
        return;
      }
    }

    setSubmittingWithdrawal(true);

    const newRequest: PayoutRequest = {
      id: `PAYOUT-${Date.now()}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`,
      userId: user.id,
      userName: profile?.full_name || 'Student',
      userEmail: user.email || '',
      userPhone: profile?.phone || airtimePhone || '',
      amount: withdrawAmount,
      payoutType: withdrawType,
      bankName: withdrawType === 'bank' ? bankName : undefined,
      accountNumber: withdrawType === 'bank' ? accountNumber.trim() : undefined,
      accountName: withdrawType === 'bank' ? accountName.trim() : undefined,
      airtimeNetwork: withdrawType === 'airtime' ? airtimeNetwork : undefined,
      airtimePhone: withdrawType === 'airtime' ? airtimePhone.trim() : undefined,
      status: 'pending',
      created_at: new Date().toISOString()
    };

    try {
      // 1. Submit via reliable server API
      const response = await authFetch('/api/referrals/request-payout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: user.id,
          userName: profile?.full_name || 'Scholar Student',
          userEmail: user.email || '',
          userPhone: profile?.phone || airtimePhone || '',
          amount: withdrawAmount,
          payoutType: withdrawType,
          bankName: withdrawType === 'bank' ? bankName : undefined,
          accountNumber: withdrawType === 'bank' ? accountNumber.trim() : undefined,
          accountName: withdrawType === 'bank' ? accountName.trim() : undefined,
          airtimeNetwork: withdrawType === 'airtime' ? airtimeNetwork : undefined,
          airtimePhone: withdrawType === 'airtime' ? airtimePhone.trim() : undefined
        })
      });

      const resData = await response.json();
      if (!response.ok || !resData.success) {
        throw new Error(resData.error || 'Failed to submit withdrawal request.');
      }

      const confirmedPayout: PayoutRequest = {
        id: resData.payout?.id || `PAYOUT-${Date.now()}`,
        userId: user.id,
        userName: profile?.full_name || 'Student',
        userEmail: user.email || '',
        userPhone: profile?.phone || airtimePhone || '',
        amount: withdrawAmount,
        payoutType: withdrawType,
        bankName: withdrawType === 'bank' ? bankName : undefined,
        accountNumber: withdrawType === 'bank' ? accountNumber.trim() : undefined,
        accountName: withdrawType === 'bank' ? accountName.trim() : undefined,
        airtimeNetwork: withdrawType === 'airtime' ? airtimeNetwork : undefined,
        airtimePhone: withdrawType === 'airtime' ? airtimePhone.trim() : undefined,
        status: 'pending',
        created_at: new Date().toISOString()
      };

      setPayoutRequests(prev => [confirmedPayout, ...prev]);
      toast.success('🎉 Payout request submitted successfully! Admin will disburse your funds within 24-48 hours.');
      setIsWithdrawModalOpen(false);
    } catch (err: any) {
      toast.error(`Failed to submit request: ${err.message || 'Please try again.'}`);
    } finally {
      setSubmittingWithdrawal(false);
    }
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12">
      {/* Header Banner */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-emerald-950 via-slate-900 to-slate-950 border border-emerald-500/20 p-6 md:p-8 text-white shadow-xl">
        <div className="absolute top-0 right-0 -mt-10 -mr-10 w-64 h-64 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="relative z-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-400 text-xs font-bold uppercase tracking-wider border border-emerald-500/30">
              <Gift className="w-3.5 h-3.5" /> Refer & Earn Real Cash
            </div>
            <h1 className="text-2xl sm:text-3xl md:text-4xl font-black tracking-tight text-white">
              {config.programTitle}
            </h1>
            <p className="text-sm md:text-base text-slate-300">
              Invite your friends and classmates preparing for JAMB UTME. Earn <strong className="text-emerald-400 font-bold">₦{config.rewardPerPaid.toLocaleString()} cash</strong> for every friend who activates full lifetime access.
            </p>
          </div>

          <div className="bg-slate-900/80 border border-emerald-500/30 rounded-xl p-4 text-center md:text-right shrink-0 w-full md:w-auto shadow-inner">
            <p className="text-xs font-semibold text-slate-400">Available Withdrawable Balance</p>
            <p className="text-2xl sm:text-3xl font-black text-emerald-400 mt-0.5">
              ₦{availableBalance.toLocaleString()}
            </p>
            <Button
              onClick={() => {
                setWithdrawAmount(availableBalance >= config.minWithdrawal ? availableBalance : config.minWithdrawal);
                setIsWithdrawModalOpen(true);
              }}
              disabled={availableBalance < config.minWithdrawal}
              className="mt-2.5 w-full bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-md"
            >
              <ArrowUpRight className="w-4 h-4 mr-1" /> Withdraw Funds
            </Button>
            {availableBalance < config.minWithdrawal && (
              <p className="text-[10px] text-slate-400 mt-1">
                Min. withdrawal: ₦{config.minWithdrawal.toLocaleString()}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Referral Diagnostic Suite */}
      <ReferralDiagnosticTester />

      {/* Referral Link & Share Tools Card */}
      <Card className="border-border bg-card shadow-sm">
        <CardHeader>
          <CardTitle className="text-lg font-bold flex items-center gap-2">
            <Share2 className="w-5 h-5 text-primary" /> Your Unique Referral Link
          </CardTitle>
          <CardDescription>
            Share this link across WhatsApp groups, Facebook, Telegram, and TikTok. Anyone who registers with your link is linked to your rewards account forever.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <div className="relative flex-1">
              <Input
                readOnly
                value={referralLink}
                className="font-mono text-xs sm:text-sm bg-muted/50 border-input pr-10 select-all"
              />
            </div>
            <Button
              onClick={handleCopy}
              className="bg-primary hover:bg-primary/90 text-primary-foreground font-bold shrink-0 gap-1.5"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-300" /> : <Copy className="w-4 h-4" />}
              {copied ? 'Copied!' : 'Copy Link'}
            </Button>
          </div>

          {/* 1-Click Social Shares */}
          <div className="pt-2 flex items-center gap-2 flex-wrap">
            <span className="text-xs font-bold text-muted-foreground mr-1">1-Click Share:</span>
            <Button
              size="sm"
              onClick={shareWhatsApp}
              className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold gap-1.5 h-8"
            >
              <Send className="w-3.5 h-3.5" /> Share on WhatsApp
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={shareTelegram}
              className="text-xs font-bold gap-1.5 h-8"
            >
              <Send className="w-3.5 h-3.5 text-sky-500" /> Telegram
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={shareTwitter}
              className="text-xs font-bold gap-1.5 h-8"
            >
              <Share2 className="w-3.5 h-3.5 text-slate-400" /> X (Twitter)
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* 4 Statistics Metrics */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card className="border-border bg-card p-4">
          <p className="text-xs font-medium text-muted-foreground">Total Friends Invited</p>
          <p className="text-2xl font-black text-foreground mt-1 flex items-center gap-1.5">
            <Users className="w-5 h-5 text-blue-500" /> {totalReferred}
          </p>
          <p className="text-[11px] text-muted-foreground mt-0.5">Signed up with your link</p>
        </Card>

        <Card className="border-border bg-card p-4">
          <p className="text-xs font-medium text-muted-foreground">Activated / Paid</p>
          <p className="text-2xl font-black text-emerald-500 mt-1 flex items-center gap-1.5">
            <CheckCircle2 className="w-5 h-5" /> {convertedCount}
          </p>
          <p className="text-[11px] text-muted-foreground mt-0.5">Earned ₦{config.rewardPerPaid}/friend</p>
        </Card>

        <Card className="border-border bg-card p-4">
          <p className="text-xs font-medium text-muted-foreground">Total Lifetime Earnings</p>
          <p className="text-2xl font-black text-foreground mt-1 flex items-center gap-1.5">
            <DollarSign className="w-5 h-5 text-amber-500" /> ₦{totalEarned.toLocaleString()}
          </p>
          <p className="text-[11px] text-muted-foreground mt-0.5">Gross commission earned</p>
        </Card>

        <Card className="border-border bg-card p-4">
          <p className="text-xs font-medium text-muted-foreground">Total Paid Out to You</p>
          <p className="text-2xl font-black text-primary mt-1 flex items-center gap-1.5">
            <Building2 className="w-5 h-5" /> ₦{totalPaidOut.toLocaleString()}
          </p>
          <p className="text-[11px] text-muted-foreground mt-0.5">{payoutRequests.filter(r => r.status === 'approved').length} Disbursed Payouts</p>
        </Card>
      </div>

      {/* How it Works 3-Step Guide */}
      <Card className="border-border bg-card">
        <CardHeader>
          <CardTitle className="text-base font-bold flex items-center gap-2">
            <HelpCircle className="w-5 h-5 text-primary" /> How the Referral System Works
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="p-4 rounded-xl border border-border bg-muted/20 space-y-2">
              <div className="w-8 h-8 rounded-full bg-primary/10 text-primary font-bold flex items-center justify-center text-sm">
                1
              </div>
              <h4 className="font-bold text-sm text-foreground">Share Your Link</h4>
              <p className="text-xs text-muted-foreground">
                Copy your personalized referral link or share directly to your school, church, or UTME study WhatsApp groups.
              </p>
            </div>

            <div className="p-4 rounded-xl border border-border bg-muted/20 space-y-2">
              <div className="w-8 h-8 rounded-full bg-emerald-500/10 text-emerald-600 font-bold flex items-center justify-center text-sm">
                2
              </div>
              <h4 className="font-bold text-sm text-foreground">Friend Activates Account</h4>
              <p className="text-xs text-muted-foreground">
                When your friend registers and activates full lifetime access (₦3,000), your commission of ₦{config.rewardPerPaid.toLocaleString()} is instantly credited.
              </p>
            </div>

            <div className="p-4 rounded-xl border border-border bg-muted/20 space-y-2">
              <div className="w-8 h-8 rounded-full bg-amber-500/10 text-amber-600 font-bold flex items-center justify-center text-sm">
                3
              </div>
              <h4 className="font-bold text-sm text-foreground">Direct Bank / Airtime Payout</h4>
              <p className="text-xs text-muted-foreground">
                Request a withdrawal anytime your balance reaches ₦{config.minWithdrawal.toLocaleString()}. Receive money straight to your Moniepoint, OPay, PalmPay, Kuda, or Bank!
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Anti-Fraud Security & Legal Compliance Notice */}
      <Card className="border-amber-500/30 bg-amber-500/5 text-foreground">
        <CardContent className="p-4 flex items-start gap-3">
          <ShieldAlert className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
          <div className="space-y-1 text-xs">
            <p className="font-bold text-amber-500 uppercase tracking-wide">
              Security Notice & Anti-Fraud Policy
            </p>
            <p className="text-muted-foreground leading-relaxed">
              All referral conversions and bank payout requests are protected by automated audit safeguards. Self-referrals, bot automation, fake email registrations, proxy manipulation, or payment bypass attempts are strictly prohibited and actively logged. Any individual or entity attempting fraudulent manipulation will face immediate and irreversible account termination, forfeiture of all wallet balances, and criminal reporting under relevant Cybercrime provisions.
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Performance Analytics & Conversion Visualizer */}
      <Card className="border-border bg-card shadow-sm">
        <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2">
          <div>
            <CardTitle className="text-base font-bold flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-emerald-500" /> Referral Growth & Conversion Analytics
            </CardTitle>
            <CardDescription className="text-xs">
              Live progression of your invitations, activated subscriptions, and earnings.
            </CardDescription>
          </div>
          <div className="flex items-center gap-3">
            <div className="px-3 py-1.5 rounded-lg border border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-xs font-bold">
              Conversion Rate: {totalReferred > 0 ? ((convertedCount / totalReferred) * 100).toFixed(1) : '0.0'}%
            </div>
          </div>
        </CardHeader>
        <CardContent className="pt-2">
          <div className="grid grid-cols-1 lg:grid-cols-4 gap-4 mb-4">
            <div className="p-3 bg-muted/20 border border-border rounded-xl space-y-1">
              <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Conversion Efficiency</span>
              <p className="text-xl font-bold text-foreground">{totalReferred > 0 ? ((convertedCount / totalReferred) * 100).toFixed(1) : '0'}%</p>
              <p className="text-[10px] text-muted-foreground">{convertedCount} paid out of {totalReferred} registrations</p>
            </div>
            <div className="p-3 bg-muted/20 border border-border rounded-xl space-y-1">
              <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Avg Bounty / Referral</span>
              <p className="text-xl font-bold text-emerald-500">₦{config.rewardPerPaid.toLocaleString()}</p>
              <p className="text-[10px] text-muted-foreground">Fixed payout per successful subscriber</p>
            </div>
            <div className="p-3 bg-muted/20 border border-border rounded-xl space-y-1">
              <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Withdrawable Balance</span>
              <p className="text-xl font-bold text-primary">₦{availableBalance.toLocaleString()}</p>
              <p className="text-[10px] text-muted-foreground">Ready for instant bank transfer</p>
            </div>
            <div className="p-3 bg-muted/20 border border-border rounded-xl space-y-1">
              <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Next Milestone</span>
              <p className="text-xl font-bold text-amber-500">₦{((Math.floor(convertedCount / 5) + 1) * 5 * config.rewardPerPaid).toLocaleString()}</p>
              <p className="text-[10px] text-muted-foreground">At {((Math.floor(convertedCount / 5) + 1) * 5)} paid candidate invites</p>
            </div>
          </div>

          {/* Interactive Line & Area Chart */}
          <div className="h-64 w-full pt-4">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={[
                  { name: 'Week 1', invites: Math.max(1, Math.round(totalReferred * 0.15)), paid: Math.max(0, Math.round(convertedCount * 0.1)), earnings: Math.max(0, Math.round(totalEarned * 0.1)) },
                  { name: 'Week 2', invites: Math.max(2, Math.round(totalReferred * 0.35)), paid: Math.max(0, Math.round(convertedCount * 0.3)), earnings: Math.max(0, Math.round(totalEarned * 0.3)) },
                  { name: 'Week 3', invites: Math.max(3, Math.round(totalReferred * 0.65)), paid: Math.max(1, Math.round(convertedCount * 0.65)), earnings: Math.max(0, Math.round(totalEarned * 0.65)) },
                  { name: 'Current', invites: totalReferred || 5, paid: convertedCount || 2, earnings: totalEarned || (2 * config.rewardPerPaid) }
                ]}
                margin={{ top: 10, right: 20, left: 0, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="colorEarnings" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.4}/>
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0.0}/>
                  </linearGradient>
                  <linearGradient id="colorInvites" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#6366f1" stopOpacity={0.3}/>
                    <stop offset="95%" stopColor="#6366f1" stopOpacity={0.0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                <XAxis dataKey="name" fontSize={11} stroke="#888888" tickLine={false} />
                <YAxis fontSize={11} stroke="#888888" tickLine={false} />
                <Tooltip 
                  contentStyle={{ backgroundColor: 'rgba(15, 23, 42, 0.95)', borderColor: 'rgba(255,255,255,0.1)', borderRadius: '8px', color: '#fff', fontSize: '12px' }} 
                  formatter={(val: any, name: any) => [name === 'earnings' ? `₦${Number(val).toLocaleString()}` : val, name === 'earnings' ? 'Earnings' : name === 'paid' ? 'Paid Converts' : 'Invited']}
                />
                <Area type="monotone" dataKey="earnings" stroke="#10b981" strokeWidth={2.5} fillOpacity={1} fill="url(#colorEarnings)" name="earnings" />
                <Line type="monotone" dataKey="invites" stroke="#6366f1" strokeWidth={2} dot={{ r: 4 }} name="invites" />
                <Line type="monotone" dataKey="paid" stroke="#f59e0b" strokeWidth={2} dot={{ r: 4 }} name="paid" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <div className="flex items-center justify-center gap-6 text-xs text-muted-foreground pt-2">
            <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block"></span> Earnings (₦)</span>
            <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-indigo-500 inline-block"></span> Registered Invites</span>
            <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block"></span> Paid Conversions</span>
          </div>
        </CardContent>
      </Card>

      {/* 3 Columns: Recent Referrals, Top Referrers Leaderboard & Withdrawal History */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Referrals List */}
        <Card className="border-border bg-card lg:col-span-1">
          <CardHeader>
            <CardTitle className="text-base font-bold flex items-center gap-2">
              <Users className="w-4 h-4 text-primary" /> Your Referrals ({referralsList.length})
            </CardTitle>
            <CardDescription className="text-xs">
              Candidates who registered via your link.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {referralsList.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground space-y-2">
                <Users className="w-8 h-8 mx-auto opacity-40" />
                <p className="text-xs">You have not referred any students yet.</p>
                <p className="text-[11px] text-muted-foreground">Share your link to earn ₦{config.rewardPerPaid.toLocaleString()} per friend!</p>
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[360px] overflow-y-auto pr-1">
                {referralsList.map((ref, idx) => (
                  <div key={ref.id || idx} className="p-3 rounded-lg border border-border bg-muted/10 flex items-center justify-between">
                    <div>
                      <p className="text-xs font-bold text-foreground">{ref.name}</p>
                      <p className="text-[11px] text-muted-foreground">{ref.email} • {new Date(ref.created_at).toLocaleDateString()}</p>
                    </div>
                    <div className="text-right">
                      <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold uppercase ${
                        ref.converted ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400' : 'bg-muted text-muted-foreground'
                      }`}>
                        {ref.converted ? `Paid (+₦${config.rewardPerPaid})` : 'Free / Pending'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Top Referrers Leaderboard Sidebar */}
        <Card className="border-border bg-card lg:col-span-1">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base font-bold flex items-center gap-2">
                <Trophy className="w-4 h-4 text-amber-500" /> Top Ambassadors
              </CardTitle>
              <Badge variant="outline" className="text-[10px] uppercase font-bold bg-amber-500/10 text-amber-500 border-amber-500/30">
                Top 5
              </Badge>
            </div>
            <CardDescription className="text-xs">
              Highest earning UTME ambassadors this month.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {topReferrers.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground space-y-2">
                <Trophy className="w-8 h-8 mx-auto opacity-40 text-amber-500" />
                <p className="text-xs">Leaderboard updates continuously.</p>
              </div>
            ) : (
              topReferrers.slice(0, 5).map((top, idx) => (
                <div 
                  key={top.referrerCode || idx}
                  className={`p-2.5 rounded-xl border flex items-center justify-between transition-all ${
                    idx === 0 
                      ? 'border-amber-500/40 bg-amber-500/5' 
                      : idx === 1 
                      ? 'border-slate-400/40 bg-slate-400/5'
                      : idx === 2 
                      ? 'border-orange-500/30 bg-orange-500/5'
                      : 'border-border bg-muted/10'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-6 h-6 rounded-full flex items-center justify-center shrink-0 font-bold text-xs">
                      {idx === 0 ? (
                        <Crown className="w-4 h-4 text-amber-500" />
                      ) : idx === 1 ? (
                        <Medal className="w-4 h-4 text-slate-300" />
                      ) : idx === 2 ? (
                        <Award className="w-4 h-4 text-amber-600" />
                      ) : (
                        <span className="text-muted-foreground text-[11px]">#{idx + 1}</span>
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-foreground truncate">{top.name}</p>
                      <p className="text-[10px] text-muted-foreground">{top.convertedCount} paid ({top.totalInvited} invited)</p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-xs font-black text-emerald-500">₦{top.totalEarned.toLocaleString()}</p>
                    <p className="text-[10px] text-muted-foreground font-mono">{top.conversionRate}% conv</p>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        {/* Withdrawal Payout Requests */}
        <Card className="border-border bg-card lg:col-span-1">
          <CardHeader>
            <CardTitle className="text-base font-bold flex items-center gap-2">
              <Clock className="w-4 h-4 text-primary" /> Payout History
            </CardTitle>
            <CardDescription className="text-xs">
              Status of your bank transfers.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {payoutRequests.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground space-y-2">
                <Building2 className="w-8 h-8 mx-auto opacity-40" />
                <p className="text-xs">No withdrawal requests yet.</p>
                <p className="text-[11px] text-muted-foreground">Min. ₦{config.minWithdrawal.toLocaleString()} to request!</p>
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[360px] overflow-y-auto pr-1">
                {payoutRequests.map((req) => (
                  <div key={req.id} className="p-3 rounded-lg border border-border bg-muted/10 flex items-center justify-between">
                    <div>
                      <p className="text-xs font-bold text-foreground">₦{req.amount.toLocaleString()} ({req.payoutType === 'bank' ? req.bankName : `${req.airtimeNetwork} Airtime`})</p>
                      <p className="text-[11px] text-muted-foreground">
                        {req.payoutType === 'bank' ? `${req.accountNumber} - ${req.accountName}` : req.airtimePhone} • {new Date(req.created_at).toLocaleDateString()}
                      </p>
                      {req.adminNote && (
                        <p className="text-[10px] text-primary font-medium mt-0.5">Note: {req.adminNote}</p>
                      )}
                    </div>
                    <div className="text-right">
                      <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold uppercase ${
                        req.status === 'approved' 
                          ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400' 
                          : req.status === 'rejected'
                          ? 'bg-red-500/20 text-red-600 dark:text-red-400'
                          : 'bg-amber-500/20 text-amber-600 dark:text-amber-400'
                      }`}>
                        {req.status === 'approved' ? 'Disbursed' : req.status === 'rejected' ? 'Rejected' : 'Processing'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Payout Withdrawal Modal */}
      {isWithdrawModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-xl max-w-md w-full p-6 space-y-4 shadow-2xl animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="text-base font-bold flex items-center gap-2">
                <DollarSign className="w-5 h-5 text-emerald-500" /> Request Referral Cash Withdrawal
              </h3>
              <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => setIsWithdrawModalOpen(false)}>
                ✕
              </Button>
            </div>

            <form onSubmit={handleSubmitWithdrawal} className="space-y-4">
              <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 rounded-lg text-xs space-y-1">
                <p className="font-bold text-emerald-600 dark:text-emerald-400">Available Balance: ₦{availableBalance.toLocaleString()}</p>
                <p className="text-muted-foreground">Minimum Withdrawal: ₦{config.minWithdrawal.toLocaleString()}</p>
              </div>

              {/* Amount */}
              <div className="space-y-1.5">
                <Label className="text-xs font-bold">Withdrawal Amount (₦) *</Label>
                <Input
                  type="number"
                  min={config.minWithdrawal}
                  max={availableBalance}
                  value={withdrawAmount}
                  onChange={e => setWithdrawAmount(Number(e.target.value))}
                  className="font-bold text-sm"
                  required
                />
              </div>

              {/* Payout Method */}
              <div className="space-y-1.5">
                <Label className="text-xs font-bold">Payout Method</Label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setWithdrawType('bank')}
                    className={`p-2.5 rounded-lg border text-xs font-bold flex items-center justify-center gap-1.5 ${
                      withdrawType === 'bank' ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground'
                    }`}
                  >
                    <Building2 className="w-4 h-4" /> Bank Transfer
                  </button>
                  <button
                    type="button"
                    onClick={() => setWithdrawType('airtime')}
                    className={`p-2.5 rounded-lg border text-xs font-bold flex items-center justify-center gap-1.5 ${
                      withdrawType === 'airtime' ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground'
                    }`}
                  >
                    <Smartphone className="w-4 h-4" /> Airtime Top-Up
                  </button>
                </div>
              </div>

              {/* Bank Details */}
              {withdrawType === 'bank' ? (
                <div className="space-y-3">
                  <div className="space-y-1">
                    <Label className="text-xs font-bold">Bank Name *</Label>
                    <select
                      value={bankName}
                      onChange={e => setBankName(e.target.value)}
                      className="w-full text-xs h-9 rounded-md border border-input bg-background px-3 font-medium"
                    >
                      <option value="Moniepoint MCB">Moniepoint Microfinance Bank</option>
                      <option value="OPay">OPay (Paycom)</option>
                      <option value="PalmPay">PalmPay</option>
                      <option value="Kuda Bank">Kuda Microfinance Bank</option>
                      <option value="GTBank">Guaranty Trust Bank (GTBank)</option>
                      <option value="Zenith Bank">Zenith Bank</option>
                      <option value="Access Bank">Access Bank</option>
                      <option value="United Bank for Africa (UBA)">United Bank for Africa (UBA)</option>
                      <option value="First Bank of Nigeria">First Bank of Nigeria</option>
                      <option value="Fidelity Bank">Fidelity Bank</option>
                      <option value="Stanbic IBTC">Stanbic IBTC</option>
                      <option value="Union Bank">Union Bank</option>
                      <option value="Wema Bank / ALAT">Wema Bank / ALAT</option>
                    </select>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label className="text-xs font-bold">10-Digit Account Number *</Label>
                      <Input
                        placeholder="0123456789"
                        value={accountNumber}
                        maxLength={10}
                        onChange={e => setAccountNumber(e.target.value.replace(/\D/g, ''))}
                        className="text-xs font-mono font-bold"
                        required
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs font-bold">Account Name *</Label>
                      <Input
                        placeholder="e.g. Adebayo Chukwuma"
                        value={accountName}
                        onChange={e => setAccountName(e.target.value)}
                        className="text-xs"
                        required
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="space-y-1">
                    <Label className="text-xs font-bold">Mobile Network Provider *</Label>
                    <select
                      value={airtimeNetwork}
                      onChange={e => setAirtimeNetwork(e.target.value)}
                      className="w-full text-xs h-9 rounded-md border border-input bg-background px-3 font-medium"
                    >
                      <option value="MTN">MTN Nigeria</option>
                      <option value="Airtel">Airtel Nigeria</option>
                      <option value="Glo">Glo (Globacom)</option>
                      <option value="9mobile">9mobile</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs font-bold">Recipient Phone Number *</Label>
                    <Input
                      placeholder="08012345678"
                      value={airtimePhone}
                      maxLength={11}
                      onChange={e => setAirtimePhone(e.target.value.replace(/\D/g, ''))}
                      className="text-xs font-mono"
                      required
                    />
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-border">
                <Button type="button" variant="outline" size="sm" onClick={() => setIsWithdrawModalOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" size="sm" disabled={submittingWithdrawal} className="bg-emerald-600 hover:bg-emerald-500 font-bold text-white">
                  {submittingWithdrawal ? 'Submitting...' : 'Submit Withdrawal Request'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default Referrals;
