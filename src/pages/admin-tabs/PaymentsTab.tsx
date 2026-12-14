import { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { CheckCircle, XCircle, CreditCard, Activity, Link2, Eye, ExternalLink, FileText, Sparkles, Save } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { authFetch } from '@/lib/apiAuth';
import { toast } from 'sonner';
import { useConfirm } from '@/hooks/useConfirm';
import { sendPaymentApprovedEmail } from '@/services/emailService';
import { getApiUrl } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';

export const PaymentsTab = () => {
  const [pendingPayments, setPendingPayments] = useState<any[]>([]);
  const [history, setHistory] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedReceipt, setSelectedReceipt] = useState<any | null>(null);
  const { confirmAction, ConfirmElement } = useConfirm();
  
  const [stats, setStats] = useState({ pendingAmount: 0, approvedAmount: 0 });
  const [promoSaving, setPromoSaving] = useState(false);
  const [promoConfig, setPromoConfig] = useState({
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
    slotsRemaining: 20,
    earlyBirdActive: true,
  });

  const fetchPricingStatus = async () => {
    try {
      const res = await authFetch(getApiUrl('/api/pricing/status'));
      const json = await res.json();
      if (json?.success && json.pricing) {
        setPromoConfig((prev) => ({ ...prev, ...json.pricing }));
      }
    } catch {}
  };

  const handleSavePromo = async () => {
    setPromoSaving(true);
    try {
      const { paidUsersCount, slotsRemaining, earlyBirdActive, effectivePrice, ...cleanSetting } = promoConfig as any;
      const res = await authFetch(getApiUrl('/api/settings/platform_pricing'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ value: cleanSetting })
      });
      if (!res.ok) throw new Error('Could not save pricing promo configuration');
      try {
        await supabase.from('admin_settings').upsert({
          setting_key: 'platform_pricing',
          setting_value: cleanSetting,
          updated_at: new Date().toISOString()
        }, { onConflict: 'setting_key' });
      } catch {}
      await fetchPricingStatus();
      toast.success('Early-bird promo & pricing saved! Student checkout updates immediately.');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save promo configuration.');
    } finally {
      setPromoSaving(false);
    }
  };

  const fetchPayments = async () => {
    setLoading(true);
    try {
      // 1. Fetch from Supabase
      let rawPending: any[] = [];
      let rawHistory: any[] = [];
      try {
        const { data: pData } = await supabase
          .from('manual_payments')
          .select('*')
          .eq('status', 'pending')
          .order('created_at', { ascending: false });
        if (pData) rawPending = pData;

        const { data: hData } = await supabase
          .from('manual_payments')
          .select('*')
          .in('status', ['approved', 'rejected'])
          .order('created_at', { ascending: false })
          .limit(25);
        if (hData) rawHistory = hData;
      } catch (sbErr) {
        console.warn('Supabase payments query notice:', sbErr);
      }

      // 2. Fetch from backend API / local store (authenticated admin endpoint)
      try {
        const apiRes = await authFetch(getApiUrl('/api/manual-payments/all'));
        const apiJson = await apiRes.json();
        if (apiJson.success && Array.isArray(apiJson.payments)) {
          apiJson.payments.forEach((p: any) => {
            if (p.status === 'pending') {
              if (!rawPending.some(existing => existing.id === p.id || (existing.user_id === p.user_id && Math.abs(new Date(existing.created_at || 0).getTime() - new Date(p.created_at || 0).getTime()) < 60000))) {
                rawPending.push(p);
              }
            } else {
              if (!rawHistory.some(existing => existing.id === p.id || (existing.user_id === p.user_id && Math.abs(new Date(existing.created_at || 0).getTime() - new Date(p.created_at || 0).getTime()) < 60000))) {
                rawHistory.push(p);
              }
            }
          });
        }
      } catch (apiErr) {
        console.warn('API payments query notice:', apiErr);
      }

      // Collect user IDs
      const userIds = Array.from(new Set([
        ...rawPending.map(p => p.user_id),
        ...rawHistory.map(p => p.user_id)
      ].filter(Boolean)));

      let profileMap: Record<string, any> = {};
      if (userIds.length > 0) {
        try {
          const { data: profiles } = await supabase
            .from('profiles')
            .select('id, full_name, email')
            .in('id', userIds);
          
          (profiles || []).forEach(p => {
            profileMap[p.id] = p;
          });
        } catch {}
      }

      const pendingWithProfiles = rawPending.map(p => ({
        ...p,
        profiles: profileMap[p.user_id] || { 
          full_name: p.user_name || 'Scholar Student', 
          email: p.user_email || 'N/A' 
        }
      }));

      const historyWithProfiles = rawHistory.map(p => ({
        ...p,
        profiles: profileMap[p.user_id] || { 
          full_name: p.user_name || 'Scholar Student', 
          email: p.user_email || 'N/A' 
        }
      }));

      // Stats calculation
      let pAmount = 0, aAmount = 0;
      pendingWithProfiles.forEach(d => { pAmount += Number(d.amount || 0); });
      historyWithProfiles.forEach(d => {
        if (d.status === 'approved') aAmount += Number(d.amount || 0);
      });

      setPendingPayments(pendingWithProfiles);
      setHistory(historyWithProfiles);
      setStats({ pendingAmount: pAmount, approvedAmount: aAmount });
    } catch (err) {
      console.warn('Error fetching payments:', err);
    }
    setLoading(false);
  };

  useEffect(() => {
    fetchPayments();
    fetchPricingStatus();
  }, []);

  const handleVerify = async (paymentId: string, userId: string, amount: number, planType: string) => {
    try {
      // 1. Call Backend API
      await authFetch(getApiUrl('/api/manual-payments/update-status'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          paymentId,
          userId,
          status: 'approved',
          amount,
          planType
        })
      }).catch(err => console.warn('API update status notice:', err));

      // 2. Direct Supabase updates
      try {
        if (paymentId && !paymentId.startsWith('mp_')) {
          await supabase.from('manual_payments').update({ 
            status: 'approved',
            approved_at: new Date().toISOString()
          }).eq('id', paymentId);
        } else if (userId) {
          await supabase.from('manual_payments').update({ 
            status: 'approved',
            approved_at: new Date().toISOString()
          }).eq('user_id', userId);
        }
      } catch {}

      const expiresAt = planType !== 'yearly'
        ? new Date(Date.now() + 100 * 365 * 24 * 60 * 60 * 1000).toISOString()
        : new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();

      // 3. Update Subscriptions
      try {
        await supabase.from('subscriptions').upsert({
          user_id: userId,
          plan: planType || 'premium',
          status: 'active',
          started_at: new Date().toISOString(),
          expires_at: expiresAt
        }, { onConflict: 'user_id' });
      } catch {
        try {
          await supabase.from('subscriptions').upsert({
            user_id: userId,
            plan_id: planType || 'premium',
            status: 'active',
            start_date: new Date().toISOString()
          });
        } catch {}
      }
      
      // 4. Update Profile status
      await supabase.from('profiles').update({ has_paid: true }).eq('id', userId);
      
      // 5. Get student profile for automated SMTP dispatch
      const { data: studentProfile } = await supabase
        .from('profiles')
        .select('email, full_name')
        .eq('id', userId)
        .maybeSingle();
      
      if (studentProfile?.email) {
        const planLabel = planType === 'lifetime' ? 'Lifetime Access' : 'Annual Pass';
        await sendPaymentApprovedEmail(studentProfile.email, studentProfile.full_name || 'Scholar', amount, planLabel).catch(() => {});
      }
      
      // 6. Activity log
      try {
        await supabase.from('activity_logs').insert({
          user_id: userId,
          activity_type: 'payment_approved',
          action: 'payment_approved',
          metadata: { amount, plan_type: planType, payment_id: paymentId }
        });
      } catch {}

      toast.success("Payment verified! Student account is now unlocked.");
      setSelectedReceipt(null);
      fetchPayments();
    } catch (error: any) {
      toast.error("Error updating payment status: " + error.message);
    }
  };

  const handleReject = async (paymentId: string, userId: string) => {
    confirmAction(
      "Reject Payment",
      "Reject this manual payment submission?",
      async () => {
        // 1. Call Backend API
        await authFetch(getApiUrl('/api/manual-payments/update-status'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            paymentId,
            userId,
            status: 'rejected'
          })
        }).catch(err => console.warn('API update status notice:', err));

        // 2. Direct Supabase update
        try {
          if (paymentId && !paymentId.startsWith('mp_')) {
            await supabase.from('manual_payments').update({ status: 'rejected' }).eq('id', paymentId);
          } else if (userId) {
            await supabase.from('manual_payments').update({ status: 'rejected' }).eq('user_id', userId);
          }
        } catch {}

        toast.success("Payment rejected.");
        setSelectedReceipt(null);
        fetchPayments();

        // Get student email
        const { data: studentProfile } = await supabase
          .from('profiles')
          .select('email, full_name')
          .eq('id', userId)
          .maybeSingle();

        if (studentProfile?.email) {
          try {
            await authFetch('/api/send-email', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                to: studentProfile.email,
                subject: 'Update Regarding Your Payment Verification - Scholars Resort',
                html: `<div style="font-family: sans-serif; padding: 20px; line-height: 1.6; border: 1px solid #e2e8f0; border-radius: 12px;">
                  <h2 style="color: #dc2626;">Payment Verification Unsuccessful</h2>
                  <p>Dear ${studentProfile.full_name || 'Scholar'},</p>
                  <p>We could not verify your recent payment receipt submission. This may be due to an unclear image, unconfirmed transaction reference, or mismatched amount.</p>
                  <p>Please double-check your transaction receipt and re-upload it on the Scholars Resort Pricing page, or contact support if you have already been debited.</p>
                  <p>Support Email: <a href="mailto:admitwise2@gmail.com">admitwise2@gmail.com</a></p>
                </div>`
              })
            });
          } catch {}
        }

        try {
          await supabase.from('activity_logs').insert({
            user_id: userId,
            activity_type: 'payment_rejected',
            action: 'payment_rejected',
            metadata: { payment_id: paymentId }
          });
        } catch {}
      },
      { destructive: true }
    );
  };

  const formatCurrency = (val: number) => {
    return new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN' }).format(val);
  };

  return (
    <div className="space-y-6">
      {ConfirmElement}
      
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 flex-wrap">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold flex items-center gap-2"><CreditCard className="w-6 h-6 text-primary shrink-0" /> Payment Operations & Manual Transfers</h2>
          <p className="text-slate-400 text-xs sm:text-sm">Manage manual transfers, bank receipts, and payment gateway logs.</p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* KPI Cards */}
        <Card className="bg-slate-900 border-slate-800 text-slate-100">
          <CardContent className="p-6">
            <div className="flex justify-between items-start mb-2">
              <div className="p-2 bg-amber-500/20 rounded-lg"><Activity className="w-5 h-5 text-amber-500" /></div>
            </div>
            <h3 className="text-sm font-medium text-slate-400">Pending Approvals</h3>
            <div className="text-2xl font-bold text-white mt-1">{formatCurrency(stats.pendingAmount)}</div>
            <p className="text-xs text-slate-500 mt-2">{pendingPayments.length} transactions waiting</p>
          </CardContent>
        </Card>

        <Card className="bg-slate-900 border-slate-800 text-slate-100">
          <CardContent className="p-6">
            <div className="flex justify-between items-start mb-2">
              <div className="p-2 bg-green-500/20 rounded-lg"><CheckCircle className="w-5 h-5 text-green-500" /></div>
            </div>
            <h3 className="text-sm font-medium text-slate-400">Total Approved</h3>
            <div className="text-2xl font-bold text-white mt-1">{formatCurrency(stats.approvedAmount)}</div>
            <p className="text-xs text-slate-500 mt-2">Historically approved volume</p>
          </CardContent>
        </Card>

        {/* Webhooks config display */}
        <Card className="bg-slate-900 border-slate-800 text-slate-100">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2"><Link2 className="w-4 h-4 text-blue-400"/> Payment Receipts & Webhooks</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              <div>
                <label className="text-[10px] uppercase font-bold text-slate-500">Bank Transfer Processing</label>
                <div className="flex items-center gap-2 mt-1">
                  <input readOnly value="Manual Bank Receipts & Auto-Verification Active" className="w-full bg-slate-950 text-slate-300 text-xs p-2 rounded border border-slate-800 font-mono" />
                </div>
              </div>
              <div className="text-xs text-slate-400 border-t border-slate-800 pt-2">
                Students can upload bank transfer screenshots or receipts for instant admin review and automated email dispatch.
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Super Admin Early-Bird Promo Card ("First 20 People Pay ₦500") */}
      <Card className="bg-slate-900 border-emerald-500/30 text-slate-100">
        <CardHeader className="pb-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base flex items-center gap-2 text-emerald-400">
                <Sparkles className="w-5 h-5" /> First-N Scholars Launch Offer (₦500 for First 20 People)
              </CardTitle>
              <CardDescription className="text-slate-400 text-xs mt-1">
                Discounted launch price automatically applies to your first {promoConfig.earlyBirdLimit} paid students, then reverts to ₦{Number(promoConfig.price || 3000).toLocaleString()}.
              </CardDescription>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <div className="flex items-center gap-2 bg-slate-950 px-3 py-1.5 rounded-lg border border-slate-800">
                <Switch
                  checked={promoConfig.earlyBirdEnabled}
                  onCheckedChange={(checked) => setPromoConfig({ ...promoConfig, earlyBirdEnabled: checked })}
                />
                <span className="text-xs font-semibold text-slate-200">
                  {promoConfig.earlyBirdEnabled ? 'Promo Active' : 'Promo Off'}
                </span>
              </div>
              <Button
                size="sm"
                onClick={handleSavePromo}
                disabled={promoSaving}
                className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs gap-1.5"
              >
                <Save className="w-3.5 h-3.5" /> {promoSaving ? 'Saving...' : 'Save Promo'}
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="text-[11px] text-slate-400 font-semibold block mb-1">Early-Bird Fee (₦)</label>
              <Input
                type="number"
                min={0}
                value={promoConfig.earlyBirdPrice}
                onChange={(e) => setPromoConfig({ ...promoConfig, earlyBirdPrice: Math.max(0, Number(e.target.value) || 0) })}
                className="bg-slate-950 border-slate-800 text-white font-bold text-sm"
              />
            </div>
            <div>
              <label className="text-[11px] text-slate-400 font-semibold block mb-1">First N Students Limit</label>
              <Input
                type="number"
                min={1}
                value={promoConfig.earlyBirdLimit}
                onChange={(e) => setPromoConfig({ ...promoConfig, earlyBirdLimit: Math.max(1, Number(e.target.value) || 1) })}
                className="bg-slate-950 border-slate-800 text-white font-bold text-sm"
              />
            </div>
            <div>
              <label className="text-[11px] text-slate-400 font-semibold block mb-1">Regular Price After Limit (₦)</label>
              <Input
                type="number"
                min={0}
                value={promoConfig.price}
                onChange={(e) => setPromoConfig({ ...promoConfig, price: Math.max(0, Number(e.target.value) || 0) })}
                className="bg-slate-950 border-slate-800 text-white font-bold text-sm"
              />
            </div>
            <div>
              <label className="text-[11px] text-slate-400 font-semibold block mb-1">Live Slots Progress</label>
              <div className="h-9 px-3 rounded-md bg-slate-950 border border-slate-800 flex items-center justify-between text-xs font-mono">
                <span className="text-emerald-400 font-bold">{promoConfig.paidUsersCount} / {promoConfig.earlyBirdLimit}</span>
                <span className="text-slate-400">{promoConfig.slotsRemaining} left</span>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Pending Table */}
      <Card className="bg-slate-900 border-slate-800 text-slate-100">
        <CardHeader>
          <CardTitle>Manual Verification Queue</CardTitle>
          <CardDescription className="text-slate-400">Requires manual review of transfer receipts.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="border border-slate-800 rounded-md overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-950/50 text-slate-400 text-xs uppercase">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Receipt / Proof</th>
                  <th className="px-4 py-3">Plan</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y border-t border-slate-800 divide-slate-800">
                {loading ? (
                  <tr><td colSpan={6} className="px-4 py-6 text-center text-slate-500">Loading queue...</td></tr>
                ) : pendingPayments.length === 0 ? (
                  <tr><td colSpan={6} className="px-4 py-6 text-center text-slate-500">Queue is empty. All caught up!</td></tr>
                ) : (
                  pendingPayments.map(payment => {
                    const receiptUrl = payment.proof_image_url || payment.proof_url;
                    return (
                      <tr key={payment.id} className="hover:bg-slate-800/50">
                        <td className="px-4 py-3 text-slate-400">{new Date(payment.created_at).toLocaleString()}</td>
                        <td className="px-4 py-3">
                          <div className="font-bold text-slate-200">{payment.profiles?.full_name}</div>
                          <div className="text-xs text-slate-500">{payment.profiles?.email}</div>
                        </td>
                        <td className="px-4 py-3 font-bold text-amber-400">{formatCurrency(payment.amount)}</td>
                        <td className="px-4 py-3">
                          {receiptUrl ? (
                            <button
                              onClick={() => setSelectedReceipt(payment)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-primary/10 hover:bg-primary/20 text-primary text-xs font-semibold border border-primary/30 transition-colors"
                            >
                              <Eye className="w-3.5 h-3.5" /> View Receipt
                            </button>
                          ) : (
                            <span className="text-slate-500 text-xs font-mono">{payment.reference || 'No proof'}</span>
                          )}
                        </td>
                        <td className="px-4 py-3 capitalize">{payment.plan_type || payment.plan_id || 'Premium Access'}</td>
                        <td className="px-4 py-3 flex gap-2 justify-end">
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button size="sm" variant="outline" onClick={() => handleReject(payment.id, payment.user_id)} className="h-8 text-red-400 border-red-900/30 hover:bg-red-950">
                                <XCircle className="w-4 h-4 mr-1"/> Reject
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>Decline payment proof and issue email notification</TooltipContent>
                          </Tooltip>

                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button size="sm" onClick={() => handleVerify(payment.id, payment.user_id, payment.amount, payment.plan_type || payment.plan_id)} className="h-8 bg-green-600 hover:bg-green-700">
                                <CheckCircle className="w-4 h-4 mr-1"/> Verify
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>Verify payment receipt, activate subscription plan, and notify student</TooltipContent>
                          </Tooltip>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* History Table */}
      <Card className="bg-slate-900 border-slate-800 text-slate-100">
        <CardHeader>
          <CardTitle>Recent Processed Transactions</CardTitle>
          <CardDescription className="text-slate-400">View audit history and submitted payment receipts.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="border border-slate-800 rounded-md overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-950/50 text-slate-400 text-xs uppercase">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Receipt</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {history.length === 0 ? (
                  <tr><td colSpan={5} className="px-4 py-6 text-center text-slate-500">No recent processed transactions.</td></tr>
                ) : (
                  history.map(item => {
                    const receiptUrl = item.proof_image_url || item.proof_url;
                    return (
                      <tr key={item.id} className="hover:bg-slate-800/40">
                        <td className="px-4 py-3 text-slate-400">{new Date(item.created_at).toLocaleString()}</td>
                        <td className="px-4 py-3">
                          <div className="font-bold text-slate-200">{item.profiles?.full_name}</div>
                          <div className="text-xs text-slate-500">{item.profiles?.email}</div>
                        </td>
                        <td className="px-4 py-3 font-semibold text-slate-200">{formatCurrency(item.amount)}</td>
                        <td className="px-4 py-3">
                          {receiptUrl ? (
                            <button
                              onClick={() => setSelectedReceipt(item)}
                              className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
                            >
                              <Eye className="w-3.5 h-3.5" /> View Proof
                            </button>
                          ) : (
                            <span className="text-slate-600 text-xs">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span className={`px-2.5 py-1 text-xs font-semibold rounded-full ${
                            item.status === 'approved' 
                              ? 'bg-green-500/20 text-green-400 border border-green-500/30' 
                              : 'bg-red-500/20 text-red-400 border border-red-500/30'
                          }`}>
                            {item.status}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Receipt Viewer Modal */}
      {selectedReceipt && (
        <Dialog open={Boolean(selectedReceipt)} onOpenChange={(open) => !open && setSelectedReceipt(null)}>
          <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto bg-slate-900 border-slate-700 text-slate-100 p-6">
            <DialogHeader>
              <DialogTitle className="text-xl font-bold flex items-center gap-2">
                <FileText className="w-5 h-5 text-primary" /> Payment Receipt Review
              </DialogTitle>
              <DialogDescription className="text-slate-400 text-xs">
                Inspect the uploaded transfer proof and verify the student's transaction.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 my-4">
              {/* Student Summary Bar */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-950/70 p-3 rounded-lg border border-slate-800 text-xs">
                <div>
                  <span className="text-slate-500 block uppercase font-semibold text-[10px]">Student</span>
                  <span className="font-bold text-slate-200">{selectedReceipt.profiles?.full_name || 'Scholar'}</span>
                </div>
                <div>
                  <span className="text-slate-500 block uppercase font-semibold text-[10px]">Email</span>
                  <span className="font-bold text-slate-300 truncate block">{selectedReceipt.profiles?.email || 'N/A'}</span>
                </div>
                <div>
                  <span className="text-slate-500 block uppercase font-semibold text-[10px]">Amount Paid</span>
                  <span className="font-bold text-amber-400">{formatCurrency(selectedReceipt.amount)}</span>
                </div>
                <div>
                  <span className="text-slate-500 block uppercase font-semibold text-[10px]">Plan</span>
                  <span className="font-bold text-primary capitalize">{selectedReceipt.plan_type || selectedReceipt.plan_id || 'Full Access'}</span>
                </div>
              </div>

              {/* Receipt Image / PDF Viewer */}
              <div className="border border-slate-800 rounded-xl overflow-hidden bg-slate-950 flex flex-col items-center justify-center p-2 min-h-[300px]">
                {selectedReceipt.proof_image_url || selectedReceipt.proof_url ? (
                  (selectedReceipt.proof_image_url || selectedReceipt.proof_url).toLowerCase().includes('.pdf') ? (
                    <div className="p-8 text-center space-y-3">
                      <FileText className="w-16 h-16 text-red-400 mx-auto" />
                      <p className="text-sm font-medium text-slate-300">PDF Document Attached</p>
                      <a
                        href={selectedReceipt.proof_image_url || selectedReceipt.proof_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-2 px-4 py-2 bg-primary text-white rounded-lg text-sm font-semibold hover:bg-primary/90 transition-colors"
                      >
                        <ExternalLink className="w-4 h-4" /> Open PDF in New Tab
                      </a>
                    </div>
                  ) : (
                    <img
                      src={selectedReceipt.proof_image_url || selectedReceipt.proof_url}
                      alt="Payment Receipt Screenshot"
                      className="max-h-[420px] w-auto max-w-full object-contain rounded-lg shadow-md"
                    />
                  )
                ) : (
                  <div className="p-8 text-center text-slate-500">No image attachment found.</div>
                )}
              </div>

              {/* Action Buttons */}
              <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-800 flex-wrap">
                <a
                  href={selectedReceipt.proof_image_url || selectedReceipt.proof_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" /> Open Full Resolution
                </a>

                <div className="flex gap-2">
                  {selectedReceipt.status === 'pending' && (
                    <>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleReject(selectedReceipt.id, selectedReceipt.user_id)}
                        className="text-red-400 border-red-900/40 hover:bg-red-950"
                      >
                        <XCircle className="w-4 h-4 mr-1" /> Reject
                      </Button>
                      <Button
                        size="sm"
                        onClick={() => handleVerify(selectedReceipt.id, selectedReceipt.user_id, selectedReceipt.amount, selectedReceipt.plan_type || selectedReceipt.plan_id)}
                        className="bg-green-600 hover:bg-green-700 text-white font-semibold"
                      >
                        <CheckCircle className="w-4 h-4 mr-1" /> Verify & Unlock Pro
                      </Button>
                    </>
                  )}
                </div>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
};
