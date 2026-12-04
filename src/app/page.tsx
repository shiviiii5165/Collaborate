'use client';

import React, { useState, useEffect, useRef } from 'react';
import { Header } from '@/components/Header';
import { Sidebar } from '@/components/Sidebar';
import { RightRail } from '@/components/RightRail';
import { ProfileView } from '@/components/ProfileView';
import { PeopleDiscoverView } from '@/components/PeopleDiscoverView';
import { ConnectionsView } from '@/components/ConnectionsView';
import { AnalyticsView } from '@/components/AnalyticsView';
import { MessagesView } from '@/components/MessagesView';
import { AdminConsoleView } from '@/components/AdminConsoleView';
import { TathastuFederationModal } from '@/components/TathastuFederationModal';
import { QuotaPaywallModal } from '@/components/QuotaPaywallModal';
import { ProfileEditModal } from '@/components/ProfileEditModal';
import { SettingsView } from '@/components/SettingsView';
import { AuthModal } from '@/components/AuthModal';
import { SignIn } from '@/components/auth/SignIn';
import { HomeFeed, PostList, ProfilePosts, SinglePost, TrendingCard } from '@/components/feed/Feed';
import { getSsoErrorMessage } from '@/lib/auth/sso-errors';
import { MemberProfile, RecommendationMatch } from '@/lib/types';
import {
  Sparkles,
  ShieldCheck,
  ArrowLeft,
  Bookmark,
  Bell,
  Check,
  LogIn,
  Lock,
  Mail,
  User,
  AlertCircle,
  RefreshCw,
  ArrowRight,
  ShieldAlert,
} from 'lucide-react';

const SESSION_HINT_KEY = 'collaborate.hasSession';

export type AuthState ='INITIALIZING' | 'AUTHENTICATED' | 'UNAUTHENTICATED' | 'TEMPORARY_ERROR';

export default function CollaborateApp() {
  const [currentUser, setCurrentUser] = useState<MemberProfile | null>(null);
  const [viewingTargetUser, setViewingTargetUser] = useState<MemberProfile | null>(null);
  const [targetConnectionStatus, setTargetConnectionStatus] = useState<string>('not_connected');
  const [currentTab, setCurrentTab] = useState<string>('home');
  const [quotaRemaining, setQuotaRemaining] = useState<number>(3);
  const [unreadMessagesCount, setUnreadMessagesCount] = useState<number>(0);
  const [unreadNotificationsCount, setUnreadNotificationsCount] = useState<number>(0);
  const [notificationsList, setNotificationsList] = useState<any[]>([]);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [recommendations, setRecommendations] = useState<RecommendationMatch[]>([]);
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [discoverHasMore, setDiscoverHasMore] = useState(false);
  const [discoverLoadingMore, setDiscoverLoadingMore] = useState(false);
  const [discoverSkill, setDiscoverSkill] = useState<string>('all');
  const [savedMembersList, setSavedMembersList] = useState<MemberProfile[]>([]);

  // Authentication State Machine
  const [authState, setAuthState] = useState<AuthState>('INITIALIZING');
  const [authErrorMessage, setAuthErrorMessage] = useState<string>('');
  const [portalError, setPortalError] = useState('');

  // Set once this browser has had a signed-in session, so returning members see the session
  // check instead of a sign-in screen flash. null until read on the client (avoids hydration mismatch).
  const [hasSessionHint, setHasSessionHint] = useState<boolean | null>(null);

  useEffect(() => {
    try {
      // auth_success: just back from AI Tathastu, so wait for the session instead of flashing the sign-in screen.
      const returningFromSso = new URLSearchParams(window.location.search).has('auth_success');
      setHasSessionHint(returningFromSso || window.localStorage.getItem(SESSION_HINT_KEY) === '1');
    } catch {
      setHasSessionHint(false);
    }
  }, []);

  useEffect(() => {
    try {
      if (authState === 'AUTHENTICATED') window.localStorage.setItem(SESSION_HINT_KEY, '1');
      else if (authState === 'UNAUTHENTICATED') window.localStorage.removeItem(SESSION_HINT_KEY);
    } catch {
      /* storage blocked: the hint is only cosmetic */
    }
  }, [authState]);


  // AI Tathastu SSO (login page)
  const [ssoAvailable, setSsoAvailable] = useState<boolean | null>(null);
  const [ssoRedirecting, setSsoRedirecting] = useState(false);
  const [linkRequired, setLinkRequired] = useState(false);
  const [linkPassword, setLinkPassword] = useState('');
  const [linkLoading, setLinkLoading] = useState(false);

  // Modals state
  const [isFederationOpen, setIsFederationOpen] = useState(false);
  const [isUpgradeOpen, setIsUpgradeOpen] = useState(false);
  const [isEditProfileOpen, setIsEditProfileOpen] = useState(false);
  const [isAuthOpen, setIsAuthOpen] = useState(false);

  // Active message recipient for direct link
  const [activeChatRecipientId, setActiveChatRecipientId] = useState<string | undefined>(undefined);

  // Single post opened from a shared link (/?post=<id>) or a notification
  const [openPostId, setOpenPostId] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const postId = params.get('post');
    if (postId && /^[A-Za-z0-9_-]{1,80}$/.test(postId)) {
      setOpenPostId(postId);
      setCurrentTab('post');
    } else if (params.get('view') === 'settings') {
      setCurrentTab('settings'); // the public profile page links here for its Public/Private switch
    }
  }, []);

  const openPost = (postId: string) => {
    setViewingTargetUser(null);
    setOpenPostId(postId);
    setCurrentTab('post');
  };

  const closePost = () => {
    setOpenPostId(null);
    setCurrentTab('home');
    if (typeof window !== 'undefined' && window.location.search.includes('post=')) {
      const params = new URLSearchParams(window.location.search);
      params.delete('post');
      const qs = params.toString();
      window.history.replaceState(null, '', `${window.location.pathname}${qs ? `?${qs}` : ''}`);
    }
  };

  const fetchSavedMembers = async () => {
    if (!currentUser) return;
    try {
      const res = await fetch('/api/saved');
      const data = await res.json();
      if (data.savedMembers) {
        setSavedMembersList(data.savedMembers);
      }
    } catch (err) {
      console.error(err);
    }
  };

  // 1. Initial Load: Fetch current user profile & notifications with Auth State Machine
  const fetchCurrentUserData = async () => {
    setAuthState('INITIALIZING');
    setAuthErrorMessage('');
    setPortalError('');

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 6000); // 6s network timeout

      const res = await fetch('/api/auth/me', { signal: controller.signal });
      clearTimeout(timeoutId);

      // Explicit unauthenticated HTTP responses
      if (res.status === 401 || res.status === 403) {
        setCurrentUser(null);
        setAuthState('UNAUTHENTICATED');
        return;
      }

      // Transient server/database failure
      if (!res.ok) {
        setCurrentUser(null);
        setAuthErrorMessage(`Authentication service temporarily unavailable (HTTP ${res.status}).`);
        setAuthState('TEMPORARY_ERROR');
        return;
      }

      const data = await res.json();
      if (data.authenticated && data.member) {
        setCurrentUser(data.member);
        setAuthState('AUTHENTICATED');
      } else {
        setCurrentUser(null);
        setAuthState('UNAUTHENTICATED');
      }
    } catch (err: any) {
      if (err.name === 'AbortError') {
        setAuthErrorMessage('Authentication request timed out. Please check your connection.');
      } else {
        setAuthErrorMessage(err.message || 'Unable to connect to authentication service.');
      }
      setAuthState('TEMPORARY_ERROR');
    }
  };

  // Watchdog timer: ensure INITIALIZING never hangs indefinitely; fails to TEMPORARY_ERROR
  useEffect(() => {
    const watchdog = setTimeout(() => {
      setAuthState((current) => {
        if (current === 'INITIALIZING') {
          setAuthErrorMessage('Authentication session check timed out. Please check your connection or retry.');
          return 'TEMPORARY_ERROR';
        }
        return current;
      });
    }, 7000);
    return () => clearTimeout(watchdog);
  }, []);

  // Discover is paged by the server (20 people per request). Page 1 replaces the list (first load,
  // search or skill change); later pages are appended as the member scrolls.
  const DISCOVER_PAGE_SIZE = 20;
  const discoverReq = useRef(0); // ignores responses from an older search that arrive late
  const discoverPageRef = useRef(1);
  const discoverLoadingRef = useRef(false);

  const discoverUrl = (page: number, skill: string) => {
    const p = new URLSearchParams({ q: searchQuery, page: String(page), pageSize: String(DISCOVER_PAGE_SIZE) });
    if (skill && skill !== 'all') p.set('skill', skill);
    return `/api/discover?${p.toString()}`;
  };

  const fetchDiscoverData = async (skill: string = discoverSkill) => {
    if (!currentUser) return;
    const reqId = ++discoverReq.current;
    discoverLoadingRef.current = true;
    try {
      const res = await fetch(discoverUrl(1, skill));
      const data = await res.json();
      if (reqId !== discoverReq.current || !res.ok) return;
      setRecommendations(data.recommendations || []);
      setSearchResults(data.results || []);
      setDiscoverHasMore(Boolean(data.hasMore));
      discoverPageRef.current = 1;
    } catch (err) {
      console.error('Failed to load discover data', err);
    } finally {
      if (reqId === discoverReq.current) discoverLoadingRef.current = false;
    }
  };

  const loadMoreDiscover = async () => {
    if (!currentUser || !discoverHasMore || discoverLoadingRef.current) return;
    const reqId = discoverReq.current;
    const next = discoverPageRef.current + 1;
    discoverLoadingRef.current = true;
    setDiscoverLoadingMore(true);
    try {
      const res = await fetch(discoverUrl(next, discoverSkill));
      const data = await res.json();
      if (reqId !== discoverReq.current) return; // the search changed meanwhile
      if (!res.ok) {
        if (res.status !== 429) setDiscoverHasMore(false); // 429: keep the button so they can retry shortly
        return;
      }
      setSearchResults((prev) => {
        const seen = new Set(prev.map((m: any) => m.id));
        return [...prev, ...(data.results || []).filter((m: any) => !seen.has(m.id))];
      });
      setDiscoverHasMore(Boolean(data.hasMore));
      discoverPageRef.current = next;
    } catch (err) {
      console.error('Failed to load more people', err);
    } finally {
      if (reqId === discoverReq.current) discoverLoadingRef.current = false;
      setDiscoverLoadingMore(false);
    }
  };

  const handleDiscoverSkillChange = (skill: string) => {
    setDiscoverSkill(skill);
    fetchDiscoverData(skill);
  };

  const fetchUnreadCount = async () => {
    if (!currentUser) return;
    try {
      const res = await fetch('/api/messages');
      const data = await res.json();
      if (data.conversations) {
        const totalUnread = data.conversations.reduce(
          (acc: number, c: any) => acc + (c.unreadCount || 0),
          0
        );
        setUnreadMessagesCount(totalUnread);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const fetchNotifications = async () => {
    if (!currentUser) return;
    try {
      const res = await fetch('/api/notifications');
      const data = await res.json();
      if (data.notifications) {
        setNotificationsList(data.notifications);
        setUnreadNotificationsCount(data.unreadCount || 0);
      }
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    fetchCurrentUserData();
  }, []);

  // AI Tathastu OAuth return: show a SAFE message for ?auth_error=<code> (unknown values
  // map to a generic message, so arbitrary text in the URL is never rendered), then
  // strip the query string so a refresh does not repeat it.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const authError = params.get('auth_error');
    const authSuccess = params.get('auth_success');
    // An expired/missing sign-in attempt (slow sign-up, another tab, a reloaded callback)
    // is retried automatically once per 2 minutes, so the user is not stuck on an error.
    if (authError === 'flow_expired') {
      const last = Number(sessionStorage.getItem('collaborate.ssoRetry') || 0);
      if (Date.now() - last > 120_000) {
        sessionStorage.setItem('collaborate.ssoRetry', String(Date.now()));
        setSsoRedirecting(true);
        window.location.replace('/api/auth/tathastu/start');
        return;
      }
    }
    if (authError) {
      if (authError === 'account_link_required') {
        setLinkRequired(true);
      }
      // Set after fetchCurrentUserData() clears portalError on mount.
      setTimeout(() => setPortalError(getSsoErrorMessage(authError)), 0);
    }
    if (authError || authSuccess) {
      params.delete('auth_error');
      params.delete('auth_success');
      const qs = params.toString();
      window.history.replaceState(null, '', `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash}`);
    }

    // Value-free availability check; if it fails the button still works and the
    // server answers with a safe auth_error.
    fetch('/api/auth/tathastu/status', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setSsoAvailable(d ? Boolean(d.enabled) : null))
      .catch(() => setSsoAvailable(null));

    // Back/forward cache: reset the loading state if the user returns to this page.
    const onPageShow = () => setSsoRedirecting(false);
    window.addEventListener('pageshow', onPageShow);
    return () => window.removeEventListener('pageshow', onPageShow);
  }, []);

  const handleSignOut = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST', cache: 'no-store' });
    } catch {
      // Even if the request fails, drop the local session view.
    }
    // Full reload clears all in-memory state (feeds, chats, SSE) and lands on the sign-in portal.
    window.location.replace('/');
  };

  const handleTathastuSso = () => {
    if (ssoRedirecting) return;
    setPortalError('');
    if (ssoAvailable === false) {
      setPortalError(getSsoErrorMessage('sso_unavailable'));
      return;
    }
    setSsoRedirecting(true);
    // Full-page navigation: the server sets the HttpOnly state/PKCE cookie and redirects.
    window.location.assign('/api/auth/tathastu/start');
  };

  const handleConfirmLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setLinkLoading(true);
    setPortalError('');
    try {
      const res = await fetch('/api/auth/tathastu/link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: linkPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.member) {
        setLinkPassword('');
        setLinkRequired(false);
        setCurrentUser(data.member);
        setAuthState('AUTHENTICATED');
      } else {
        if (data.error && data.error !== 'link_password_invalid') setLinkRequired(false);
        setPortalError(getSsoErrorMessage(data.error));
      }
    } catch {
      setPortalError(getSsoErrorMessage('provider_unavailable'));
    } finally {
      setLinkLoading(false);
    }
  };

  useEffect(() => {
    if (currentUser) {
      fetchDiscoverData();
      fetchUnreadCount();
      fetchNotifications();
      fetchSavedMembers();
    }
  }, [currentUser?.id]);

  useEffect(() => {
    if (currentUser && currentTab === 'saved') {
      fetchSavedMembers();
    }
  }, [currentTab, currentUser]);

  // Wait until typing pauses: one request per search, not one per keystroke.
  useEffect(() => {
    if (!currentUser) return;
    const t = setTimeout(() => fetchDiscoverData(), 300);
    return () => clearTimeout(t);
  }, [searchQuery]);

  // Handle viewing another member's full profile (enforcing daily 3-view quota)
  const handleViewProfile = async (targetId: string) => {
    if (!currentUser) return;
    if (targetId === currentUser.id) {
      setViewingTargetUser(null);
      setCurrentTab('profile');
      return;
    }

    try {
      const res = await fetch(`/api/profiles?id=${encodeURIComponent(targetId)}`);
      const data = await res.json();

      if (res.status === 402 || data.error === 'QUOTA_EXCEEDED') {
        setQuotaRemaining(0);
        setIsUpgradeOpen(true);
        return;
      }

      if (data.member) {
        setViewingTargetUser(data.member);
        setTargetConnectionStatus(data.connectionStatus || 'not_connected');
        if (data.quota) {
          setQuotaRemaining(data.quota.remaining);
        }
        setCurrentTab('view_member');
      }
    } catch (err) {
      console.error('Error fetching member profile', err);
    }
  };

  // Handle sending connection request
  const handleSendConnection = async (toId: string) => {
    if (!currentUser) return;
    try {
      const res = await fetch('/api/connections', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'send_request',
          fromId: currentUser.id,
          toId,
          introMessage: 'Hi, I would love to connect and explore collaboration on AI projects!',
        }),
      });
      const data = await res.json();
      if (data.success) {
        alert('Connection request sent with professional introduction note!');
        setTargetConnectionStatus('request_sent');
        fetchDiscoverData();
        fetchNotifications();
      } else if (data.error) {
        alert(data.error);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleOpenChatWith = (recipientId: string) => {
    setActiveChatRecipientId(recipientId);
    setCurrentTab('messages');
  };

  // --------------------------------------------------------------------------
  // First-time visitors (no session hint, no OAuth return in progress) see the sign-in screen
  // immediately while the session check runs in the background; a signed-in result swaps
  // straight into the app.
  // --------------------------------------------------------------------------
  const publicFirst = hasSessionHint === false && authState !== 'AUTHENTICATED';
  if (hasSessionHint === null && authState === 'INITIALIZING') {
    // One client tick before localStorage is read: a plain background, no spinner flash.
    return <div style={{ minHeight: '100vh', background: '#fdf8f1' }} />;
  }

  // --------------------------------------------------------------------------
  // STATE 1: INITIALIZING (Indicates active session bootstrap)
  // --------------------------------------------------------------------------
  if (authState === 'INITIALIZING' && !publicFirst) {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#F8FAFC',
          fontFamily: 'var(--font-sans, sans-serif)',
          padding: 20,
        }}
      >
        <div style={{ textAlign: 'center', maxWidth: 380 }}>
          <div style={{ fontSize: '1.6rem', fontWeight: 800, color: '#4F46E5', marginBottom: 6 }}>
            Collaborate<span style={{ color: '#0F172A' }}>.</span>
          </div>
          <div style={{ color: '#64748B', fontSize: '0.9rem', marginBottom: 20 }}>
            Initializing secure identity session...
          </div>
          <div
            style={{
              width: 32,
              height: 32,
              border: '3px solid #E2E8F0',
              borderTopColor: '#4F46E5',
              borderRadius: '50%',
              animation: 'spin 0.8s linear infinite',
              margin: '0 auto 20px',
            }}
          />
          <button
            onClick={() => setAuthState('UNAUTHENTICATED')}
            style={{
              background: 'transparent',
              border: 'none',
              color: '#6366F1',
              fontSize: '0.82rem',
              fontWeight: 600,
              cursor: 'pointer',
              textDecoration: 'underline',
            }}
          >
            Taking too long? Go to Sign In
          </button>
        </div>
      </div>
    );
  }

  // --------------------------------------------------------------------------
  // STATE 2: TEMPORARY_ERROR (Network timeout, 5xx server outage, or database issue)
  // --------------------------------------------------------------------------
  if (authState === 'TEMPORARY_ERROR' && !publicFirst) {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#F8FAFC',
          fontFamily: 'var(--font-sans, sans-serif)',
          padding: 24,
        }}
      >
        <div
          style={{
            background: '#FFFFFF',
            border: '1px solid #E2E8F0',
            borderRadius: 16,
            padding: 32,
            maxWidth: 440,
            width: '100%',
            textAlign: 'center',
            boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.05)',
          }}
        >
          <div
            style={{
              width: 52,
              height: 52,
              borderRadius: '50%',
              background: '#FEE2E2',
              color: '#DC2626',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 16px',
            }}
          >
            <AlertCircle size={26} />
          </div>
          <h2 style={{ fontSize: '1.25rem', fontWeight: 700, color: '#0F172A', marginBottom: 8 }}>
            Connection Notice
          </h2>
          <p style={{ color: '#64748B', fontSize: '0.88rem', lineHeight: 1.5, marginBottom: 24 }}>
            {authErrorMessage || 'The backend service could not be reached. Please check server status.'}
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <button
              onClick={() => fetchCurrentUserData()}
              style={{
                background: '#4F46E5',
                color: '#FFFFFF',
                border: 'none',
                borderRadius: 8,
                padding: '11px 18px',
                fontSize: '0.9rem',
                fontWeight: 600,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
              }}
            >
              <RefreshCw size={16} />
              Retry Connection
            </button>
            <button
              onClick={() => setAuthState('UNAUTHENTICATED')}
              style={{
                background: '#F1F5F9',
                color: '#334155',
                border: 'none',
                borderRadius: 8,
                padding: '11px 18px',
                fontSize: '0.9rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Continue to Sign In
            </button>
          </div>
        </div>
      </div>
    );
  }

  // --------------------------------------------------------------------------
  // STATE 3: UNAUTHENTICATED: AI Tathastu sign-in
  // --------------------------------------------------------------------------
  if (publicFirst || authState === 'UNAUTHENTICATED' || !currentUser) {
    return (
      <SignIn
        error={portalError}
        redirecting={ssoRedirecting}
        ssoAvailable={ssoAvailable}
        onContinue={handleTathastuSso}
        linkSlot={
          linkRequired ? (
            <form
              onSubmit={handleConfirmLink}
              aria-labelledby="link-confirm-heading"
              style={{
                background: '#F0FDFA',
                border: '1px solid #99F6E4',
                borderRadius: 14,
                padding: 16,
                marginBottom: 18,
                textAlign: 'left',
              }}
            >
              <h2 id="link-confirm-heading" style={{ fontSize: '0.92rem', fontWeight: 700, color: '#1c1f4a', margin: '0 0 6px' }}>
                Link your AI Tathastu account
              </h2>
              <p style={{ fontSize: '0.8rem', color: '#4a4e78', margin: '0 0 12px', lineHeight: 1.45 }}>
                You already have a Collaborate account with this email. Enter its password once to link it. Your
                connections and messages stay exactly as they are.
              </p>
              <label htmlFor="link-password" style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#1c1f4a', marginBottom: 6 }}>
                Collaborate password
              </label>
              <input
                id="link-password"
                type="password"
                required
                autoComplete="current-password"
                value={linkPassword}
                onChange={(e) => setLinkPassword(e.target.value)}
                style={{
                  width: '100%',
                  padding: '10px 12px',
                  borderRadius: 10,
                  border: '1px solid #CBD5E1',
                  fontSize: '1rem',
                  marginBottom: 10,
                }}
              />
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="submit"
                  disabled={linkLoading}
                  aria-busy={linkLoading}
                  style={{
                    flex: '1 1 160px',
                    minHeight: 44,
                    background: linkLoading ? '#94A3B8' : '#0F766E',
                    color: '#FFFFFF',
                    border: 'none',
                    borderRadius: 10,
                    fontWeight: 600,
                    cursor: linkLoading ? 'not-allowed' : 'pointer',
                  }}
                >
                  {linkLoading ? 'Linking…' : 'Confirm & link account'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLinkRequired(false);
                    setLinkPassword('');
                    setPortalError('');
                  }}
                  style={{
                    flex: '1 1 100px',
                    minHeight: 44,
                    background: '#FFFFFF',
                    color: '#334155',
                    border: '1px solid #CBD5E1',
                    borderRadius: 10,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : undefined
        }
      />
    );
  }

  return (
    <div className="app-shell">
      {/* Full-Viewport Left Sidebar: Starts at x=0, y=0, height 100dvh */}
      <Sidebar
        currentTab={currentTab}
        onNavigate={(tab) => {
          setViewingTargetUser(null);
          setCurrentTab(tab);
        }}
        currentUser={currentUser}
        unreadMessagesCount={unreadMessagesCount}
        onOpenAdmin={() => setCurrentTab('admin')}
      />

      {/* Right Application Workspace: Fixed Top Header + Independently Scrollable Workspace */}
      <div className="app-workspace">
        {/* Top Header: Sticky at top of workspace */}
        <Header
          currentTab={currentTab}
          onNavigate={(tab) => {
            setViewingTargetUser(null);
            setCurrentTab(tab);
          }}
          currentUser={currentUser}
          quotaRemaining={quotaRemaining}
          unreadMessagesCount={unreadMessagesCount}
          unreadNotificationsCount={unreadNotificationsCount}
          onOpenUpgradeModal={() => setIsUpgradeOpen(true)}
          onOpenFederationModal={() => setIsFederationOpen(true)}
          onOpenAuth={() => setIsAuthOpen(true)}
          onSignOut={handleSignOut}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
        />

        {/* Workspace Scroll Container: Independent vertical scrolling */}
        <div className="workspace-scroll-area">
          <div className="main-layout">

        {/* Center Content Area */}
        <main className="center-content">
          {/* Guests only: a sign-in prompt. Signed-in members switch account from the header. */}
          {!currentUser && (
            <div
              className="identity-banner"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                background: '#FFFFFF',
                border: '1px solid #E2E8F0',
                borderRadius: '12px',
                padding: '10px 18px',
                boxShadow: 'var(--shadow-sm)',
              }}
            >
              <span style={{ fontSize: '0.82rem', color: '#64748B' }}>
                Sign in or register to connect and collaborate.
              </span>
              <button
                className="btn-secondary"
                style={{ fontSize: '0.78rem', padding: '5px 12px' }}
                onClick={() => setIsAuthOpen(true)}
              >
                <LogIn size={13} />
                <span>Sign In / Register</span>
              </button>
            </div>
          )}

          {/* View Tab: Home = professional social feed */}
          {currentTab === 'home' && currentUser && (
            <HomeFeed
              currentUser={currentUser}
              searchQuery={searchQuery}
              onClearSearch={() => setSearchQuery('')}
              onViewProfile={handleViewProfile}
            />
          )}

          {/* View Tab: a single post (shared link / notification) */}
          {currentTab === 'post' && currentUser && openPostId && (
            <SinglePost postId={openPostId} currentUser={currentUser} onViewProfile={handleViewProfile} onBack={closePost} />
          )}

          {/* View Tab: My Profile = the complete profile dashboard (unchanged) + a Posts tab */}
          {(currentTab === 'profile' || (currentTab === 'home' && !currentUser)) && (
            currentUser ? (
              <ProfileView
                member={currentUser}
                isSelf={true}
                onEditProfile={() => setIsEditProfileOpen(true)}
                onOpenFederationSync={() => setIsFederationOpen(true)}
                onProfileUpdated={(updated) => setCurrentUser(updated)}
                postsSlot={<ProfilePosts currentUser={currentUser} authorId={currentUser.id} isSelf onViewProfile={handleViewProfile} />}
              />
            ) : (
              <div
                style={{
                  background: '#FFFFFF',
                  borderRadius: 16,
                  padding: 40,
                  textAlign: 'center',
                  border: '1px solid #E2E8F0',
                  boxShadow: 'var(--shadow-sm)',
                }}
              >
                <div
                  style={{
                    width: 64,
                    height: 64,
                    borderRadius: '50%',
                    background: 'rgba(99, 102, 241, 0.1)',
                    color: '#6366F1',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    margin: '0 auto 16px',
                  }}
                >
                  <Sparkles size={32} />
                </div>
                <h2 style={{ fontSize: '1.4rem', fontWeight: 700, marginBottom: 8, color: '#0F172A' }}>
                  Welcome to Collaborate.
                </h2>
                <p style={{ color: '#64748B', maxWidth: 460, margin: '0 auto 24px', fontSize: '0.92rem' }}>
                  Independent Professional Networking by AI Tathastu. Connect with verified builders, researchers, and engineers.
                </p>
                <button
                  className="btn-primary"
                  style={{ padding: '10px 24px', fontSize: '0.9rem' }}
                  onClick={() => setIsAuthOpen(true)}
                >
                  Sign In with AI Tathastu Single Sign-On
                </button>
              </div>
            )
          )}

          {/* View Tab: Another Member's Profile */}
          {currentTab === 'view_member' && viewingTargetUser && (
            <div>
              <button
                className="btn-secondary"
                style={{ marginBottom: 14, fontSize: '0.8rem' }}
                onClick={() => setCurrentTab('discover')}
              >
                <ArrowLeft size={14} /> Back to Discover
              </button>

              <ProfileView
                key={viewingTargetUser.id}
                member={viewingTargetUser}
                isSelf={false}
                postsSlot={<ProfilePosts currentUser={currentUser} authorId={viewingTargetUser.id} isSelf={false} onViewProfile={handleViewProfile} />}
                connectionStatus={targetConnectionStatus}
                onConnect={() => handleSendConnection(viewingTargetUser.id)}
                onMessage={() => {
                  if (targetConnectionStatus === 'accepted') {
                    handleOpenChatWith(viewingTargetUser.id);
                  } else {
                    alert('Direct messages are permitted only between accepted connections.');
                  }
                }}
              />
            </div>
          )}

          {/* View Tab: Discover People */}
          {currentTab === 'discover' && (
            <PeopleDiscoverView
              recommendations={recommendations}
              searchResults={searchResults}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              onViewProfile={handleViewProfile}
              onConnect={handleSendConnection}
              onRefresh={() => fetchDiscoverData()}
              hasMore={discoverHasMore}
              loadingMore={discoverLoadingMore}
              onLoadMore={loadMoreDiscover}
              selectedSkill={discoverSkill}
              onSkillChange={handleDiscoverSkillChange}
              quotaRemaining={quotaRemaining}
              userPlan={currentUser.plan}
              onOpenUpgradeModal={() => setIsUpgradeOpen(true)}
            />
          )}

          {/* View Tab: Connections */}
          {currentTab === 'connections' && (
            <ConnectionsView
              currentUser={currentUser}
              onOpenChatWith={handleOpenChatWith}
              onViewProfile={handleViewProfile}
              onNavigateDiscover={() => setCurrentTab('discover')}
            />
          )}

          {/* View Tab: Messages */}
          {currentTab === 'messages' && (
            <MessagesView
              currentUser={currentUser}
              initialRecipientId={activeChatRecipientId}
            />
          )}

          {/* View Tab: Admin Console */}
          {currentTab === 'admin' && <AdminConsoleView />}

          {/* View Tab: Analytics */}
          {currentTab === 'analytics' && currentUser && (
            <AnalyticsView onEditProfile={() => setIsEditProfileOpen(true)} onNavigate={(tab) => setCurrentTab(tab)} />
          )}

          {/* View Tab: Notifications */}
          {currentTab === 'notifications' && (
            <div className="info-card">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
                <Bell size={20} color="#4F46E5" />
                <h2 style={{ fontSize: '1.2rem', fontWeight: 800 }}>Notifications</h2>
              </div>
              {notificationsList.length === 0 ? (
                <div style={{ color: '#94A3B8', fontSize: '0.86rem' }}>No notifications right now.</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {notificationsList.map((n) => (
                    <div
                      key={n.id}
                      style={{
                        padding: '12px 16px',
                        background: n.isRead ? '#F8FAFC' : '#EEF2FF',
                        borderRadius: 10,
                        border: '1px solid',
                        borderColor: n.isRead ? '#E2E8F0' : '#C7D2FE',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 700, fontSize: '0.88rem', color: '#0F172A' }}>
                          {n.title}
                        </div>
                        <div style={{ fontSize: '0.8rem', color: '#475569', marginTop: 2 }}>
                          {n.body}
                        </div>
                        <div style={{ fontSize: '0.72rem', color: '#94A3B8', marginTop: 4 }}>
                          {new Date(n.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
                      {n.type === 'post_activity' && n.postId && (
                        <button
                          className="btn-secondary"
                          style={{ fontSize: '0.74rem', padding: '4px 10px' }}
                          onClick={async () => {
                            if (!n.isRead) {
                              await fetch('/api/notifications', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ notifId: n.id }),
                              });
                              fetchNotifications();
                            }
                            openPost(n.postId);
                          }}
                        >
                          View post
                        </button>
                      )}
                      {!n.isRead && (
                        <button
                          className="btn-secondary"
                          style={{ fontSize: '0.74rem', padding: '4px 10px' }}
                          onClick={async () => {
                            await fetch('/api/notifications', {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ notifId: n.id }),
                            });
                            fetchNotifications();
                          }}
                        >
                          <Check size={12} /> Mark Read
                        </button>
                      )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* View Tab: Saved */}
          {currentTab === 'saved' && (
            <div className="info-card">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: 10,
                      background: '#EEF2FF',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: '#4F46E5',
                    }}
                  >
                    <Bookmark size={20} />
                  </div>
                  <div>
                    <h2 style={{ fontSize: '1.25rem', fontWeight: 800, color: '#0F172A', margin: 0 }}>
                      Saved Profiles & Peers ({savedMembersList.length})
                    </h2>
                    <p style={{ color: '#64748B', fontSize: '0.82rem', margin: '3px 0 0' }}>
                      Persistent bookmarks of verified builders, researchers, and potential collaborators.
                    </p>
                  </div>
                </div>
              </div>

              {savedMembersList.length === 0 ? (
                <div
                  style={{
                    padding: '48px 24px',
                    textAlign: 'center',
                    background: '#F8FAFC',
                    borderRadius: 14,
                    border: '1px dashed #CBD5E1',
                    color: '#64748B',
                  }}
                >
                  <Bookmark size={36} color="#94A3B8" style={{ margin: '0 auto 12px', display: 'block' }} />
                  <div style={{ fontWeight: 700, fontSize: '1rem', color: '#334155', marginBottom: 6 }}>
                    No Saved Profiles Yet
                  </div>
                  <p style={{ maxWidth: 440, margin: '0 auto 18px', fontSize: '0.86rem', lineHeight: 1.5 }}>
                    When you find peers with relevant skills or complementary research interests in Discover People, bookmark them to quickly revisit their profiles here.
                  </p>
                  <button className="btn-primary" onClick={() => setCurrentTab('discover')}>
                    Browse People Directory
                  </button>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {savedMembersList.map((m) => (
                    <div
                      key={m.id}
                      style={{
                        padding: '16px 20px',
                        background: '#FFFFFF',
                        borderRadius: 14,
                        border: '1px solid #E2E8F0',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 16,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 14, flex: 1, minWidth: 0 }}>
                        <img
                          src={m.avatarUrl}
                          alt={m.fullName}
                          style={{ width: 48, height: 48, borderRadius: '50%', objectFit: 'cover' }}
                        />
                        <div style={{ minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span style={{ fontWeight: 800, fontSize: '0.95rem', color: '#0F172A' }}>
                              {m.fullName}
                            </span>
                            {m.isVerified && (
                              <span style={{ fontSize: '0.72rem', color: '#0284C7', fontWeight: 700 }}>
                                ✓ Verified
                              </span>
                            )}
                          </div>
                          <div
                            style={{
                              fontSize: '0.8rem',
                              color: '#64748B',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              marginTop: 2,
                            }}
                          >
                            {m.headline}
                          </div>
                          {m.skills && m.skills.length > 0 && (
                            <div style={{ display: 'flex', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
                              {m.skills.slice(0, 3).map((sk, idx) => (
                                <span
                                  key={idx}
                                  style={{
                                    fontSize: '0.7rem',
                                    background: '#F1F5F9',
                                    color: '#475569',
                                    padding: '2px 8px',
                                    borderRadius: 6,
                                  }}
                                >
                                  {sk}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <button
                          className="btn-secondary"
                          style={{ fontSize: '0.78rem', padding: '6px 14px' }}
                          onClick={() => handleViewProfile(m.id)}
                        >
                          View Profile
                        </button>
                        <button
                          className="btn-secondary"
                          style={{
                            fontSize: '0.78rem',
                            padding: '6px 12px',
                            color: '#DC2626',
                            borderColor: '#FECACA',
                          }}
                          onClick={async () => {
                            await fetch('/api/saved', {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ action: 'remove', targetMemberId: m.id }),
                            });
                            fetchSavedMembers();
                          }}
                          title="Remove from saved"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* View Tab: Saved — bookmarked posts */}
          {currentTab === 'saved' && (
            <div className="info-card">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
                <div
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 10,
                    background: '#EEF2FF',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: '#4F46E5',
                  }}
                >
                  <Bookmark size={20} />
                </div>
                <div>
                  <h2 style={{ fontSize: '1.25rem', fontWeight: 800, color: '#0F172A', margin: 0 }}>Saved Posts</h2>
                  <p style={{ color: '#64748B', fontSize: '0.82rem', margin: '3px 0 0' }}>
                    Posts you saved from the feed. Only you can see what you have saved.
                  </p>
                </div>
              </div>
              <PostList
                currentUser={currentUser}
                filter="saved"
                onViewProfile={handleViewProfile}
                emptyState={
                  <div className="feed-empty feed-empty-inline">
                    No saved posts yet. Use <strong>Save</strong> on any post in your feed to keep it here.
                  </div>
                }
              />
            </div>
          )}

          {/* View Tab: Settings */}
          {currentTab === 'settings' && currentUser && (
            <SettingsView
              currentUser={currentUser}
              onProfileUpdated={(updated) => {
                setCurrentUser(updated);
              }}
              onOpenUpgradeModal={() => setIsUpgradeOpen(true)}
              onOpenFederationModal={() => setIsFederationOpen(true)}
            />
          )}
        </main>

        {/* Right Rail: People You May Know & EORA AI Guide */}
        <RightRail
          recommendations={recommendations}
          currentUser={currentUser}
          onConnect={handleSendConnection}
          onViewProfile={handleViewProfile}
          onViewAllPeople={() => {
            setViewingTargetUser(null);
            setCurrentTab('discover');
          }}
          extra={
            currentTab === 'home' ? (
              <TrendingCard onTopic={(t) => setSearchQuery(`#${t}`)} />
            ) : undefined
          }
        />
          </div>
        </div>
      </div>

      {/* Modals */}
      <TathastuFederationModal
        isOpen={isFederationOpen}
        onClose={() => setIsFederationOpen(false)}
        currentUser={currentUser}
        onSyncComplete={fetchCurrentUserData}
      />

      <QuotaPaywallModal
        isOpen={isUpgradeOpen}
        onClose={() => setIsUpgradeOpen(false)}
        currentUser={currentUser}
        onUpgradeSuccess={fetchCurrentUserData}
      />

      <ProfileEditModal
        isOpen={isEditProfileOpen}
        onClose={() => setIsEditProfileOpen(false)}
        currentUser={currentUser}
        onSaveSuccess={(updated) => setCurrentUser(updated)}
      />

      <AuthModal
        isOpen={isAuthOpen}
        onClose={() => setIsAuthOpen(false)}
        onAuthSuccess={(newMember) => {
          setCurrentUser(newMember);
          setViewingTargetUser(null);
          setCurrentTab('home');
        }}
      />
    </div>
  );
}
