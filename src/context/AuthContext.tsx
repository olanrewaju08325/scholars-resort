import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { supabase, clearStaleSupabaseAuthStorage } from '@/lib/supabase';
import { getApiUrl } from '@/lib/utils';
import { apiHealthFetch } from '@/utils/api-health';
import { toast } from 'sonner';
import type { Session, User } from '@supabase/supabase-js';
import {
  DEVICE_MODE_META,
  type DeviceMode,
  detectHardwareDeviceMode,
  normalizeDeviceMode,
} from '@/utils/deviceMode';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface Profile {
  id: string;
  role: 'student' | 'admin' | 'super_admin' | 'superadmin' | 'suspended';
  full_name: string;
  email?: string;
  phone?: string;
  device_uuid?: string;
  has_paid: boolean;
  onboarding_completed?: boolean;
  streak_days?: number;
  streak_freezes?: number;
  longest_streak?: number;
  last_study_date?: string;
  target_score?: number;
  target_university?: string;
  daily_study_goal_minutes?: number;
  utme_subjects?: string[];
  exam_date?: string;
  avatar_url?: string;
  invite_code?: string;
  xp?: number;
  coins?: number;
  created_at?: string;
  updated_at?: string;
  referral_code?: string;
  referral_balance?: number | string;
  wallet_balance?: number | string;
  referred_by?: string;
  referral_code_used?: string;
  status?: string;
  subscription_plan?: string;
}

interface AuthContextType {
  user: User | null;
  profile: Profile | null;
  isDeviceLocked: boolean;
  loading: boolean;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  profile: null,
  isDeviceLocked: false,
  loading: true,
  signOut: async () => {},
  refreshProfile: async () => {},
});

// ─── Provider ─────────────────────────────────────────────────────────────────

export const AUTHORIZED_ADMIN_EMAILS = ['admitwise2@gmail.com', 'olanrewajuhamilot@gmail.com'];

const isAdminRole = (role?: string | null): boolean => {
  const normalized = String(role || '').toLowerCase().trim();
  return normalized === 'admin' || normalized === 'super_admin' || normalized === 'superadmin';
};

const isAuthorizedAdminEmail = (email?: string | null): boolean => {
  const clean = (email || '').toLowerCase().trim();
  return Boolean(clean && AUTHORIZED_ADMIN_EMAILS.some((adminEmail) => adminEmail.toLowerCase() === clean));
};

const isDeadSessionError = (msg?: string | null): boolean => {
  const lower = (msg || '').toLowerCase();
  return (
    lower.includes('refresh token') ||
    lower.includes('invalid token') ||
    lower.includes('jwt expired') ||
    lower.includes('session_not_found') ||
    lower.includes('auth session or user missing') ||
    lower.includes('session missing')
  );
};

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(() => {
    try {
      const cached = localStorage.getItem('scholars_cached_profile');
      if (cached) return JSON.parse(cached);
    } catch {}
    return null;
  });
  const [isDeviceLocked, setIsDeviceLocked] = useState(false);
  const [lockedPairedMode, setLockedPairedMode] = useState<DeviceMode | null>(null);
  const [loading, setLoading] = useState(true);
  const [resetRequesting, setResetRequesting] = useState(false);
  const isMounted = useRef(true);
  const isFetchingProfile = useRef(false);
  const userRef = useRef<User | null>(null);
  const profileRef = useRef<Profile | null>(profile);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);

  useEffect(() => {
    isMounted.current = true;
    return () => { isMounted.current = false; };
  }, []);

  /**
   * Save loaded profile to state & local persistent cache
   */
  const commitProfile = (p: Profile) => {
    if (!isMounted.current) return;
    profileRef.current = p;
    setProfile(p);
    try {
      localStorage.setItem('scholars_cached_profile', JSON.stringify(p));
    } catch {}
  };

  const resetClientAuthState = () => {
    clearStaleSupabaseAuthStorage();
    userRef.current = null;
    profileRef.current = null;
    if (isMounted.current) {
      setUser(null);
      setProfile(null);
      setIsDeviceLocked(false);
      setLoading(false);
    }
  };

  /**
   * Fetch profile with retry logic and exponential backoff to handle network drops and connection resets.
   * Accepts an optional knownSession directly from auth listeners to avoid redundant getSession() lock calls.
   */
  const fetchProfile = async (userId: string, attempt = 1, knownSession: Session | null = null): Promise<void> => {
    const MAX_ATTEMPTS = 4;
    const TIMEOUT_MS = 10000;

    try {
      isFetchingProfile.current = true;

      // 0. Resolve active session (prefer passed session to avoid lock contention during signIn)
      let currentSession = knownSession;
      if (!currentSession || currentSession.user?.id !== userId) {
        const { data: sessionData, error: sessErr } = await supabase.auth.getSession();
        if (sessErr && isDeadSessionError(sessErr.message)) {
          resetClientAuthState();
          return;
        }
        currentSession = sessionData?.session ?? null;
      }

      const sessionUser = currentSession?.user;
      if (!currentSession || !sessionUser || sessionUser.id !== userId) {
        console.warn('[AuthContext] No active session found for userId:', userId);
        if (isMounted.current) {
          setLoading(false);
        }
        return;
      }

      // 1. Fetch authoritatively from backend API with verified Bearer token
      let loadedProfile: Profile | null = null;
      try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (currentSession.access_token) {
          headers['Authorization'] = `Bearer ${currentSession.access_token}`;
        }
        const apiRes = await apiHealthFetch(getApiUrl(`/api/profile/${userId}`), { headers });
        if (apiRes.ok) {
          const apiData = await apiRes.json();
          if (apiData && apiData.success && apiData.profile) {
            loadedProfile = apiData.profile as Profile;
          }
        }
      } catch (err) {
        console.warn('API profile fetch notice:', err);
      }

      // 2. Fallback to Supabase direct query if API didn't return
      if (!loadedProfile) {
        const fetchPromise = supabase
          .from('profiles')
          .select('*')
          .eq('id', userId)
          .maybeSingle();

        const timeoutPromise = new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Profile fetch timeout')), TIMEOUT_MS)
        );

        const { data, error } = await Promise.race([fetchPromise, timeoutPromise]) as Awaited<typeof fetchPromise>;
        if (data && !error) {
          loadedProfile = data as Profile;
        }
      }

      if (!isMounted.current) return;

      if (loadedProfile) {
        // Normalize super_admin / superadmin to admin-compatible flag cleanly while keeping server fidelity
        if (isAdminRole(loadedProfile.role)) {
          loadedProfile.role = 'admin';
        }

        // Ensure phone from auth metadata is synced if missing in profile
        const userMetaPhone = sessionUser.user_metadata?.phone_number || sessionUser.user_metadata?.phone;
        if (!loadedProfile.phone && userMetaPhone) {
          loadedProfile.phone = userMetaPhone;
          supabase.from('profiles').update({ phone: userMetaPhone }).eq('id', userId).then();
        }

        // Master admin auto-elevation check using both profile and authenticated user email sources
        const currentEmail = (sessionUser.email || loadedProfile.email || '').toLowerCase().trim();
        const isMasterAdmin = isAuthorizedAdminEmail(currentEmail);

        if (isMasterAdmin) {
          loadedProfile.role = 'admin';
          loadedProfile.email = currentEmail;
          loadedProfile.has_paid = true;
          loadedProfile.onboarding_completed = true;
          supabase.from('profiles').update({
            role: 'admin',
            email: currentEmail,
            has_paid: true,
            onboarding_completed: true
          }).eq('id', userId).then();
        }

        commitProfile(loadedProfile);
        setLoading(false);
      } else {
        // Profile row does not exist yet — create a default profile row safely
        console.warn(`[AuthContext] No profile record found for user ${userId}. Creating default profile...`);
        const userEmail = (sessionUser.email || '').toLowerCase().trim();
        const isAdminEmail = isAuthorizedAdminEmail(userEmail);
        const assignedRole: Profile['role'] = isAdminEmail ? 'admin' : 'student';
        const userMetaPhone = sessionUser.user_metadata?.phone_number || sessionUser.user_metadata?.phone || '';

        const newProfile: Partial<Profile> = {
          id: userId,
          role: assignedRole,
          full_name: sessionUser.user_metadata?.full_name || sessionUser.email?.split('@')[0] || 'Scholar Student',
          email: sessionUser.email || '',
          phone: userMetaPhone,
          has_paid: isAdminEmail ? true : false,
          onboarding_completed: isAdminEmail ? true : false,
          streak_days: 0,
          xp: 0,
          coins: 0,
        };

        try {
          const { data: upsertData, error: upsertErr } = await supabase
            .from('profiles')
            .upsert(newProfile, { onConflict: 'id' })
            .select('*')
            .maybeSingle();

          if (upsertErr) {
            console.warn('[AuthContext] Profile upsert notice:', upsertErr.message);
          }

          if (isMounted.current) {
            commitProfile((upsertData as Profile) || (newProfile as Profile));
            setLoading(false);
          }
        } catch {
          if (isMounted.current) {
            commitProfile(newProfile as Profile);
            setLoading(false);
          }
        }
      }
    } catch (err: any) {
      if (!isMounted.current) return;
      if (attempt < MAX_ATTEMPTS) {
        const delay = Math.min(800 * Math.pow(2, attempt - 1), 8000) + Math.random() * 250;
        console.warn(`[AuthContext] Profile fetch attempt ${attempt} threw (${err.message}). Retrying in ${Math.round(delay)}ms...`);
        await new Promise((r) => setTimeout(r, delay));
        return fetchProfile(userId, attempt + 1, knownSession);
      }
      console.warn('[AuthContext] Profile fetch threw error, using fallback profile:', err);
      if (isMounted.current) {
        const activeUser = knownSession?.user || userRef.current;
        const userEmail = (activeUser?.email || '').toLowerCase().trim();
        const isAdminEmail = isAuthorizedAdminEmail(userEmail);
        const fallbackRole: Profile['role'] = isAdminEmail ? 'admin' : 'student';

        if (!profileRef.current || profileRef.current.id !== userId) {
          commitProfile({
            id: userId,
            role: fallbackRole,
            full_name: activeUser?.user_metadata?.full_name || 'Scholar Student',
            email: activeUser?.email || '',
            has_paid: isAdminEmail ? true : false,
            onboarding_completed: isAdminEmail ? true : false,
            xp: 0,
            coins: 0,
          });
        }
        setLoading(false);
      }
    } finally {
      isFetchingProfile.current = false;
    }
  };

  const refreshProfile = async () => {
    const activeUser = userRef.current || user;
    if (activeUser) await fetchProfile(activeUser.id);
  };

  // Persistent session verification & heartbeat
  useEffect(() => {
    let sessionInterval: NodeJS.Timeout;

    const verifySession = async () => {
      try {
        const { data: { session }, error } = await supabase.auth.getSession();
        if (!isMounted.current) return;

        if (error) {
          console.warn('[AuthContext] Session verification warning:', error.message);
          if (isDeadSessionError(error.message)) {
            try {
              await supabase.auth.signOut({ scope: 'local' });
            } catch (_) {}
            resetClientAuthState();
            return;
          }
          // Even on non-fatal errors, never hang the app on loading=true
          setLoading(false);
          return;
        }

        if (session?.user) {
          userRef.current = session.user;
          setUser(session.user);
          const currentProf = profileRef.current;
          if (!currentProf || currentProf.id !== session.user.id) {
            fetchProfile(session.user.id, 1, session);
          } else {
            setLoading(false);
          }
        } else {
          // If no active session from Supabase but cached state exists (e.g. returning months later), try refresh once
          const hadCachedUserOrProfile = Boolean(userRef.current || profileRef.current);
          if (hadCachedUserOrProfile) {
            try {
              const { data: refreshed, error: refreshErr } = await supabase.auth.refreshSession();
              if (!isMounted.current) return;
              if (!refreshErr && refreshed?.session?.user) {
                userRef.current = refreshed.session.user;
                setUser(refreshed.session.user);
                fetchProfile(refreshed.session.user.id, 1, refreshed.session);
                return;
              }
            } catch (_) {}
          }
          // Cleanly clear stale cached tokens/profiles and unblock the UI
          resetClientAuthState();
        }
      } catch (e) {
        console.warn('[AuthContext] verifySession exception:', e);
        if (isMounted.current) {
          setLoading(false);
        }
      }
    };

    // 1. Initial verification on mount
    verifySession();

    // 2. Listen for auth state changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (!isMounted.current) return;
      if (event === 'SIGNED_OUT' || !session?.user) {
        resetClientAuthState();
        return;
      }
      userRef.current = session.user;
      setUser(session.user);
      fetchProfile(session.user.id, 1, session);
    });

    // 3. Periodic heartbeat verification every 60 seconds
    sessionInterval = setInterval(verifySession, 60000);

    // 4. Re-verify when tab becomes visible or focused
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        verifySession();
      }
    };
    window.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', verifySession);

    return () => {
      subscription.unsubscribe();
      clearInterval(sessionInterval);
      window.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', verifySession);
    };
  }, []);

  // Listen to profile changes in Realtime (for instant has_paid update after admin approval)
  useEffect(() => {
    if (!user) return;
    const channel = supabase
      .channel(`profile_changes_${user.id}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'profiles',
          filter: `id=eq.${user.id}`,
        },
        (payload) => {
          if (isMounted.current) {
            setProfile((prev) => {
              const next = prev ? { ...prev, ...payload.new } : (payload.new as Profile);
              profileRef.current = next;
              try {
                localStorage.setItem('scholars_cached_profile', JSON.stringify(next));
              } catch {}
              return next;
            });
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user]);

  // Device Lock Check — runs once profile is loaded (1 account = 1 device + paired mode for paid students)
  useEffect(() => {
    if (!profile) return;

    // Admins and Master Accounts are completely exempt from Device Lock
    if (
      isAdminRole(profile.role) ||
      isAuthorizedAdminEmail(profile.email) ||
      isAuthorizedAdminEmail(user?.email)
    ) {
      setIsDeviceLocked(false);
      setLockedPairedMode(null);
      const localDeviceId = localStorage.getItem('scholars_resort_device_uuid');
      if (!localDeviceId) {
        const newDeviceId = profile.device_uuid || crypto.randomUUID();
        localStorage.setItem('scholars_resort_device_uuid', newDeviceId);
      }
      setLoading(false);
      return;
    }

    const localDeviceId = localStorage.getItem('scholars_resort_device_uuid');
    let uuidLocked = false;

    if (!localDeviceId && !profile.device_uuid) {
      // First login ever — register this device
      const newDeviceId = crypto.randomUUID();
      localStorage.setItem('scholars_resort_device_uuid', newDeviceId);
      supabase.from('profiles').update({ device_uuid: newDeviceId }).eq('id', profile.id).then();
      uuidLocked = false;
    } else if (!localDeviceId && profile.device_uuid) {
      // New device or cleared storage
      uuidLocked = true;
    } else if (profile.device_uuid && localDeviceId !== profile.device_uuid) {
      // Different device than registered
      uuidLocked = true;
    }

    // Paid Device Mode Enforcement (e.g. if user paid strictly for Phone Mode, prevent using on Desktop/Tablet)
    const pairedMode = normalizeDeviceMode(
      (user?.user_metadata as any)?.preferred_device_mode || (profile as any)?.preferred_device_mode
    );
    const currentHardware = detectHardwareDeviceMode();
    const modeMismatch = Boolean(profile.has_paid && pairedMode && currentHardware !== pairedMode);

    setLockedPairedMode(modeMismatch ? pairedMode : null);
    setIsDeviceLocked(uuidLocked || modeMismatch);
    setLoading(false);
  }, [profile, user]);

  const handleRequestDeviceReset = async () => {
    if (!profile || resetRequesting) return;
    setResetRequesting(true);
    try {
      const { error } = await supabase.from('support_tickets').insert({
        user_id: profile.id,
        category: 'device_reset',
        subject: lockedPairedMode ? 'Device Mode Switch Request' : 'Device Reset Request',
        message: lockedPairedMode
          ? `User ${profile.full_name} (${profile.id}) requested a switch from paired ${DEVICE_MODE_META[lockedPairedMode].shortLabel} to ${DEVICE_MODE_META[detectHardwareDeviceMode()].shortLabel}.`
          : `User ${profile.full_name} (${profile.id}) is requesting a device reset. Their account is locked to a different device.`,
        status: 'open',
      });
      if (error) throw error;
      toast.success('Reset request submitted! An admin will approve it shortly.');
    } catch {
      toast.error('Could not submit reset request. Contact support at admitwise2@gmail.com');
    } finally {
      setResetRequesting(false);
    }
  };

  const signOut = async () => {
    try {
      await supabase.auth.signOut();
    } catch (err) {
      console.warn('[AuthContext] SignOut notice:', err);
    } finally {
      resetClientAuthState();
    }
  };

  return (
    <AuthContext.Provider value={{ user, profile, isDeviceLocked, loading, signOut, refreshProfile }}>
      {!loading && isDeviceLocked ? (
        <div className="min-h-[100dvh] bg-slate-950 text-slate-200 flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-slate-900 border border-slate-800 p-6 sm:p-8 rounded-2xl text-center shadow-2xl space-y-4">
            <div className="w-16 h-16 rounded-full bg-amber-500/10 border border-amber-500/20 flex items-center justify-center mx-auto mb-2">
              <svg className="w-8 h-8 text-amber-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m0 0v2m0-2h2m-2 0H10m2-8V5a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2" />
              </svg>
            </div>
            <h2 className="text-2xl font-bold text-amber-400">
              {lockedPairedMode ? `${DEVICE_MODE_META[lockedPairedMode].shortLabel} Only` : 'Device Security Policy'}
            </h2>
            
            <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 text-left space-y-2 text-xs text-slate-300">
              <p className="font-semibold text-slate-200 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-amber-400 inline-block"></span>
                Why are you seeing this screen?
              </p>
              <p className="text-slate-400 leading-relaxed">
                To guarantee examination integrity, UTME mock score fairness, and account security, each student account is paired to <strong>one active device</strong>.
              </p>
              {lockedPairedMode ? (
                <p className="text-slate-400 leading-relaxed">
                  This account was activated for <strong>{DEVICE_MODE_META[lockedPairedMode].label}</strong> and is currently opened on a <strong>{DEVICE_MODE_META[detectHardwareDeviceMode()].shortLabel}</strong>. Please open it on your paired device, or request a device switch below.
                </p>
              ) : (
                <p className="text-slate-400 leading-relaxed">
                  Your account is currently bound to your previous device. You can continue studying on your original device, or click below to submit a 1-click device reset request.
                </p>
              )}
            </div>

            <button
              onClick={handleRequestDeviceReset}
              disabled={resetRequesting}
              className="w-full min-h-[48px] bg-primary text-primary-foreground font-bold rounded-xl hover:bg-primary/90 transition-colors disabled:opacity-60 disabled:cursor-not-allowed shadow-lg shadow-primary/20 text-sm"
            >
              {resetRequesting ? 'Submitting Reset Request...' : lockedPairedMode ? 'Request Device Mode Switch' : 'Request Instant Device Reset'}
            </button>
            <button
              onClick={signOut}
              className="w-full min-h-[44px] text-xs text-slate-400 hover:text-slate-200 transition-colors"
            >
              Sign out and use original device
            </button>
          </div>
        </div>
      ) : (
        children
      )}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
