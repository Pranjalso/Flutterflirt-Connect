import React from 'react';
import {
  Hash,
  Lock,
  Search,
  MessageSquare,
  Zap,
  ShieldCheck,
  Users,
  ArrowRight,
  CheckCircle2,
  Webhook,
  Headphones,
  UserPlus,
  ChevronRight,
  Video,
} from 'lucide-react';
import { User, Workspace } from '../types';

interface LandingPageProps {
  user?: User | null;
  workspaces?: Workspace[];
  onOpenAuth: (mode: 'login' | 'register') => void;
  onLaunchWorkspace?: (ws: Workspace) => void;
  onCreateWorkspace?: () => void;
  onSwitchAccount?: () => void;
  onOpenProfile?: () => void;
  onInstantMeet?: () => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  user,
  workspaces = [],
  onOpenAuth,
  onLaunchWorkspace,
  onCreateWorkspace,
  onSwitchAccount,
  onOpenProfile,
  onInstantMeet,
}) => {
  return (
    <div className="h-screen w-full overflow-y-auto overflow-x-hidden bg-white text-slate-900 font-sans antialiased">
      {/* Sticky Glassmorphic Navbar */}
      <header className="sticky top-0 z-40 bg-white/85 backdrop-blur-xl border-b border-slate-200/70">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-2">
          <div className="flex items-center gap-6 md:gap-10 min-w-0">
            <div className="flex items-center gap-2 cursor-pointer flex-shrink-0">
              <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white flex items-center justify-center shadow-md shadow-indigo-600/20">
                <Zap className="w-4 h-4" />
              </div>
              <span className="font-bold text-base sm:text-lg tracking-tight text-slate-900 whitespace-nowrap">
                FlutterFlirt <span className="text-indigo-600">Connect</span>
              </span>
            </div>

            <nav className="hidden lg:flex items-center gap-7 text-sm font-medium text-slate-600">
              <a href="#features" className="hover:text-slate-900 transition-colors">
                Product
              </a>
              <a href="#channels" className="hover:text-slate-900 transition-colors">
                Solutions
              </a>
              <a href="#security" className="hover:text-slate-900 transition-colors">
                Enterprise
              </a>
              <a href="#realtime" className="hover:text-slate-900 transition-colors">
                Resources
              </a>
            </nav>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-3 flex-shrink-0">
            {user ? (
              <>
                <button
                  onClick={onOpenProfile}
                  className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:text-indigo-600 bg-slate-100 hover:bg-indigo-50 border border-slate-200 rounded-xl transition-all cursor-pointer"
                >
                  <span className="w-6 h-6 rounded-lg bg-indigo-600 text-white font-bold flex items-center justify-center text-[11px]">
                    {user.full_name?.charAt(0)?.toUpperCase() || 'U'}
                  </span>
                  <span className="hidden sm:inline">{user.full_name}</span>
                </button>
                <button
                  onClick={onSwitchAccount}
                  className="hidden sm:inline-flex px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 border border-slate-200 hover:border-slate-300 rounded-xl transition-all cursor-pointer"
                >
                  Switch Account
                </button>
                <button
                  onClick={onCreateWorkspace}
                  className="px-4 py-2.5 text-xs font-semibold tracking-wide bg-slate-900 hover:bg-indigo-600 text-white rounded-xl shadow-sm transition-all cursor-pointer"
                >
                  CREATE A NEW WORKSPACE
                </button>
              </>
            ) : (
              <>
                <button
                  onClick={() => onOpenAuth('login')}
                  className="px-2.5 sm:px-4 py-1.5 sm:py-2 text-xs sm:text-sm font-semibold text-slate-700 hover:text-indigo-600 transition-colors cursor-pointer whitespace-nowrap"
                >
                  Sign In
                </button>
                <button
                  onClick={() => onOpenAuth('register')}
                  className="px-3 sm:px-5 py-2 sm:py-2.5 text-xs sm:text-sm font-semibold bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl shadow-md shadow-indigo-600/20 transition-all cursor-pointer whitespace-nowrap"
                >
                  Get Started
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Logged-In Workspace Launcher */}
      {user ? (
        <section className="relative bg-[#0F172A] text-white pt-14 pb-20 px-4 sm:px-6 border-b border-slate-800">
          <div className="relative max-w-5xl mx-auto">
            <div className="mb-10 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
              <div>
                <div className="inline-flex items-center gap-2 px-2.5 py-1 mb-3 text-xs font-medium text-slate-300 bg-slate-800/80 border border-slate-700 rounded-md">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                  {user.email}
                </div>
                <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-white">
                  Your Workspaces
                </h1>
                <p className="text-slate-400 mt-1.5 text-sm sm:text-base">
                  Select a workspace to open channels, direct messages, and huddles.
                </p>
              </div>
              <div className="flex items-center gap-2.5 self-start sm:self-auto">
                {onInstantMeet && (
                  <button
                    onClick={onInstantMeet}
                    className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-medium rounded-lg transition-colors cursor-pointer flex items-center gap-1.5 shadow-sm"
                  >
                    <Video className="w-4 h-4" />
                    <span>Instant Meeting</span>
                  </button>
                )}
                {onCreateWorkspace && (
                  <button
                    onClick={onCreateWorkspace}
                    className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium rounded-lg transition-colors cursor-pointer"
                  >
                    + New Workspace
                  </button>
                )}
              </div>
            </div>

            <div className="grid md:grid-cols-12 gap-6 items-start">
              {/* My Workspaces Card */}
              <div className="md:col-span-7 bg-white text-slate-900 rounded-2xl shadow-2xl shadow-black/30 border border-slate-200/80 overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-100 bg-slate-50/80 flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Workspaces for {user.full_name}
                  </span>
                  <span className="text-xs font-semibold text-indigo-600 bg-indigo-50 px-2.5 py-0.5 rounded-full">
                    {workspaces.length} active
                  </span>
                </div>

                <div className="divide-y divide-slate-100">
                  {workspaces.length === 0 ? (
                    <div className="p-10 text-center">
                      <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto mb-3">
                        <Zap className="w-6 h-6" />
                      </div>
                      <h3 className="font-bold text-slate-900 text-base">No workspaces yet</h3>
                      <p className="text-xs text-slate-500 mt-1 mb-5 max-w-xs mx-auto">
                        Create your first workspace to unlock channels, DMs, and realtime collaboration.
                      </p>
                      <button
                        onClick={onCreateWorkspace}
                        className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold rounded-xl shadow-md shadow-indigo-600/20 transition-all cursor-pointer"
                      >
                        + Create Your First Workspace
                      </button>
                    </div>
                  ) : (
                    workspaces.map((ws) => (
                      <button
                        type="button"
                        key={ws.id}
                        onClick={() => onLaunchWorkspace?.(ws)}
                        className="w-full text-left p-5 flex items-center justify-between hover:bg-slate-50/90 transition-all cursor-pointer group"
                      >
                        <div className="flex items-center gap-4">
                          <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white font-bold flex items-center justify-center text-base shadow-md shadow-indigo-600/20 group-hover:scale-105 transition-transform">
                            {ws.name.slice(0, 2).toUpperCase()}
                          </div>
                          <div>
                            <h3 className="font-bold text-slate-900 text-base group-hover:text-indigo-600 transition-colors">
                              {ws.name}
                            </h3>
                            <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                              Ready to launch · <span className="capitalize font-medium">{ws.role || 'member'}</span>
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 text-xs font-semibold text-slate-400 group-hover:text-indigo-600 transition-colors">
                          <span className="hidden sm:inline">Launch</span>
                          <div className="w-9 h-9 rounded-xl bg-slate-100 group-hover:bg-indigo-600 group-hover:text-white text-slate-600 flex items-center justify-center transition-all">
                            <ArrowRight className="w-4 h-4" />
                          </div>
                        </div>
                      </button>
                    ))
                  )}
                </div>

                <div className="px-6 py-4 bg-slate-50/80 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <button
                    onClick={onCreateWorkspace}
                    className="font-semibold text-indigo-600 hover:text-indigo-700 hover:underline cursor-pointer"
                  >
                    + Create a new workspace
                  </button>
                  <button
                    onClick={onSwitchAccount}
                    className="text-slate-500 hover:text-slate-800 hover:underline cursor-pointer"
                  >
                    Try a different email address
                  </button>
                </div>
              </div>

              {/* Right-side Quick Action Cards */}
              <div className="md:col-span-5 space-y-4">
                <div className="bg-white/95 backdrop-blur text-slate-900 p-6 rounded-2xl shadow-xl border border-slate-200/80 flex items-start justify-between gap-4">
                  <div>
                    <h3 className="font-bold text-base text-slate-900">Talk things through in real time.</h3>
                    <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
                      Jump into channels, reply in threads, and see live presence across your team.
                    </p>
                    <button
                      onClick={() => (workspaces[0] ? onLaunchWorkspace?.(workspaces[0]) : onCreateWorkspace?.())}
                      className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 border border-slate-300 hover:border-indigo-600 hover:text-indigo-600 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                    >
                      <span>{workspaces[0] ? `Open ${workspaces[0].name}` : 'Create Workspace'}</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="w-11 h-11 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center flex-shrink-0">
                    <Headphones className="w-5 h-5" />
                  </div>
                </div>

                <div className="bg-white/95 backdrop-blur text-slate-900 p-6 rounded-2xl shadow-xl border border-slate-200/80 flex items-start justify-between gap-4">
                  <div>
                    <h3 className="font-bold text-base text-slate-900">Invite your teammates.</h3>
                    <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
                      Onboard engineers, designers, and partners with role-based invite links.
                    </p>
                    <button
                      onClick={() => (workspaces[0] ? onLaunchWorkspace?.(workspaces[0]) : onCreateWorkspace?.())}
                      className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 border border-slate-300 hover:border-indigo-600 hover:text-indigo-600 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                    >
                      <span>Manage Invites</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="w-11 h-11 rounded-2xl bg-violet-50 text-violet-600 flex items-center justify-center flex-shrink-0">
                    <UserPlus className="w-5 h-5" />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      ) : (
        /* Logged-Out Hero Section */
        <section className="relative overflow-hidden bg-gradient-to-b from-slate-50 via-white to-white pt-20 pb-24">
          <div className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 w-[800px] h-[360px] bg-indigo-500/10 blur-[120px] rounded-full" />

          <div className="relative max-w-7xl mx-auto px-6 grid lg:grid-cols-2 gap-14 items-center">
            <div>
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 mb-6 text-xs font-semibold tracking-wide text-indigo-700 bg-indigo-50 border border-indigo-200/80 rounded-full">
                <span>BUILT FOR MODERN TEAMS</span>
              </div>
              <h1 className="text-4xl sm:text-5xl lg:text-[54px] font-extrabold tracking-tight text-slate-900 leading-[1.08]">
                Made for people.{' '}
                <span className="bg-gradient-to-r from-indigo-600 to-violet-600 bg-clip-text text-transparent">
                  Built for productivity.
                </span>
              </h1>
              <p className="mt-6 text-lg text-slate-600 leading-relaxed max-w-xl">
                Connect your teams, organize conversations into public and private channels,
                collaborate in threads, and automate alerts with incoming webhooks—all in real time.
              </p>

              <div className="mt-8 sm:mt-9 flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-3">
                <button
                  onClick={() => onInstantMeet?.()}
                  className="w-full sm:w-auto justify-center px-6 py-3.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-xl shadow-lg shadow-emerald-600/25 flex items-center gap-2 transition-all cursor-pointer"
                >
                  <Video className="w-4 h-4" />
                  <span>Start Instant Meeting</span>
                </button>
                <button
                  onClick={() => onOpenAuth('register')}
                  className="w-full sm:w-auto justify-center px-6 py-3.5 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-xl shadow-lg shadow-indigo-600/25 flex items-center gap-2 transition-all cursor-pointer"
                >
                  <span>Create a Workspace</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>

              <div className="mt-7 flex flex-wrap items-center gap-6 text-xs text-slate-500 font-medium">
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500" /> Free to start
                </span>
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500" /> Gap-free WebSocket sync
                </span>
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500" /> Role-based security
                </span>
              </div>
            </div>

            {/* Product Preview Card */}
            <div className="rounded-2xl border border-slate-200/90 shadow-2xl shadow-slate-900/10 overflow-hidden bg-[#111827] text-slate-200">
              <div className="h-10 bg-[#0B0F19] px-4 flex items-center gap-2 border-b border-slate-800">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
                <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                <span className="ml-3 text-[11px] text-slate-400 font-medium">
                  connect.flutterflirt.com — Acme Corp
                </span>
              </div>
              <div className="grid grid-cols-12 h-80">
                <div className="col-span-4 bg-[#111827] border-r border-slate-800 p-3.5 space-y-3 text-xs">
                  <div className="font-bold text-white flex items-center justify-between">
                    <span>Acme Corp</span>
                    <span className="w-2 h-2 rounded-full bg-emerald-500" />
                  </div>
                  <div className="space-y-1">
                    <div className="text-[10px] uppercase font-bold text-slate-500">Channels</div>
                    <div className="px-2.5 py-1.5 rounded-lg bg-indigo-600 text-white font-medium flex items-center gap-1.5">
                      <Hash className="w-3.5 h-3.5" /> general
                    </div>
                    <div className="px-2.5 py-1.5 rounded-lg text-slate-400 flex items-center gap-1.5">
                      <Hash className="w-3.5 h-3.5" /> engineering
                    </div>
                    <div className="px-2.5 py-1.5 rounded-lg text-slate-400 flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5" /> leadership
                    </div>
                  </div>
                </div>
                <div className="col-span-8 bg-[#F8FAFC] text-slate-900 p-4 flex flex-col justify-between">
                  <div className="space-y-3">
                    <div className="flex gap-2.5">
                      <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white font-bold flex items-center justify-center text-xs">
                        N
                      </div>
                      <div>
                        <div className="text-xs font-bold">
                          Naveen <span className="text-slate-400 font-normal ml-1">10:30 AM</span>
                        </div>
                        <p className="text-xs text-slate-700 mt-0.5">
                          Welcome to <span className="bg-indigo-100 text-indigo-700 px-1 rounded font-semibold">@Raj</span>! Production deploy is live. 🚀
                        </p>
                        <div className="mt-1.5 flex gap-1.5">
                          <span className="px-2 py-0.5 text-[10px] bg-white border border-slate-200 rounded-full font-semibold">
                            🔥 3
                          </span>
                          <span className="px-2 py-0.5 text-[10px] bg-indigo-50 text-indigo-600 border border-indigo-200 rounded-md font-semibold">
                            2 replies
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-400">
                    Message #general
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Trusted By Strip */}
      <section className="py-10 bg-white border-t border-slate-100">
        <div className="max-w-7xl mx-auto px-6 text-center">
          <p className="text-[11px] font-bold uppercase tracking-widest text-slate-400 mb-6">
            Trusted by high-velocity engineering & operations teams
          </p>
          <div className="flex flex-wrap items-center justify-center gap-10 text-slate-400 font-bold text-sm tracking-tight">
            <span>EVServe</span>
            <span>BizBox</span>
            <span>Acme Corp</span>
            <span>NovaLabs</span>
            <span>CloudScale</span>
          </div>
        </div>
      </section>

      {/* Feature Grid */}
      <section id="features" className="py-20 bg-slate-50/80 border-t border-slate-200/70">
        <div className="max-w-7xl mx-auto px-6">
          <div className="text-center max-w-2xl mx-auto mb-14">
            <h2 className="text-3xl font-bold text-slate-900 tracking-tight">
              Everything your team needs to move faster
            </h2>
            <p className="mt-3 text-slate-600">
              Built from the ground up with isolated workspaces, sequence-ordered messaging,
              and instant WebSocket delivery.
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-6">
            <div id="channels" className="bg-white p-7 rounded-2xl border border-slate-200/80 shadow-sm hover:shadow-md transition-shadow">
              <div className="w-11 h-11 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center mb-4">
                <Hash className="w-5 h-5" />
              </div>
              <h3 className="font-bold text-slate-900 text-base">Public & Private Channels</h3>
              <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                Organize work by topic, department, or project. Keep sensitive discussions locked to invited members only.
              </p>
            </div>

            <div id="realtime" className="bg-white p-7 rounded-2xl border border-slate-200/80 shadow-sm hover:shadow-md transition-shadow">
              <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center mb-4">
                <MessageSquare className="w-5 h-5" />
              </div>
              <h3 className="font-bold text-slate-900 text-base">Threads, Reactions & Pins</h3>
              <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                Keep channels clean with side-panel threads, react with emojis, and pin critical decisions for easy reference.
              </p>
            </div>

            <div className="bg-white p-7 rounded-2xl border border-slate-200/80 shadow-sm hover:shadow-md transition-shadow">
              <div className="w-11 h-11 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center mb-4">
                <Search className="w-5 h-5" />
              </div>
              <h3 className="font-bold text-slate-900 text-base">Full-Text Search (⌘K)</h3>
              <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                Find any message or decision instantly with PostgreSQL GIN search that strictly respects channel permissions.
              </p>
            </div>

            <div className="bg-white p-7 rounded-2xl border border-slate-200/80 shadow-sm hover:shadow-md transition-shadow">
              <div className="w-11 h-11 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center mb-4">
                <Users className="w-5 h-5" />
              </div>
              <h3 className="font-bold text-slate-900 text-base">DMs & Live Presence</h3>
              <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                Start 1-on-1 or group direct messages up to 9 people, with real-time online/away status and typing indicators.
              </p>
            </div>

            <div className="bg-white p-7 rounded-2xl border border-slate-200/80 shadow-sm hover:shadow-md transition-shadow">
              <div className="w-11 h-11 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center mb-4">
                <Webhook className="w-5 h-5" />
              </div>
              <h3 className="font-bold text-slate-900 text-base">Incoming Webhooks</h3>
              <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                Connect CI/CD pipelines, monitoring alerts, and external tools to post directly into any channel.
              </p>
            </div>

            <div id="security" className="bg-white p-7 rounded-2xl border border-slate-200/80 shadow-sm hover:shadow-md transition-shadow">
              <div className="w-11 h-11 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center mb-4">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <h3 className="font-bold text-slate-900 text-base">Enterprise Security</h3>
              <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                Rotating refresh tokens with reuse detection, tenant isolation, audit logs, and presigned file uploads.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Bottom CTA */}
      <section className="py-16 bg-[#0B0F19] text-white text-center px-6">
        <h2 className="text-3xl font-bold tracking-tight">Ready to bring your team together?</h2>
        <p className="text-slate-400 mt-2 max-w-xl mx-auto text-sm">
          Create your workspace in seconds and invite your teammates with a single link.
        </p>
        <div className="mt-7 flex justify-center gap-4">
          <button
            onClick={() => (user ? onCreateWorkspace?.() : onOpenAuth('register'))}
            className="px-6 py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-xl shadow-lg shadow-indigo-600/25 transition-all cursor-pointer"
          >
            {user ? 'Create a New Workspace' : 'Get Started Free'}
          </button>
        </div>
      </section>

      {/* Multi-Column Slack-style Footer */}
      <footer className="bg-white border-t border-slate-200 pt-14 pb-10 px-6">
        <div className="max-w-7xl mx-auto grid grid-cols-2 md:grid-cols-5 gap-8 pb-10 border-b border-slate-200">
          <div className="col-span-2 md:col-span-1">
            <div className="flex items-center gap-2 mb-3">
              <div className="w-7 h-7 rounded-lg bg-indigo-600 text-white flex items-center justify-center">
                <Zap className="w-4 h-4" />
              </div>
              <span className="font-bold text-slate-900">FlutterFlirt</span>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              Team messaging built for speed, security, and modern engineering teams.
            </p>
          </div>
          <div>
            <h4 className="font-bold text-xs uppercase tracking-wider text-slate-900 mb-3">Product</h4>
            <ul className="space-y-2 text-xs text-slate-600">
              <li><a href="#features" className="hover:text-indigo-600">Channels</a></li>
              <li><a href="#realtime" className="hover:text-indigo-600">Threads & DMs</a></li>
              <li><a href="#features" className="hover:text-indigo-600">Full-Text Search</a></li>
              <li><a href="#features" className="hover:text-indigo-600">Incoming Webhooks</a></li>
            </ul>
          </div>
          <div>
            <h4 className="font-bold text-xs uppercase tracking-wider text-slate-900 mb-3">Solutions</h4>
            <ul className="space-y-2 text-xs text-slate-600">
              <li><a href="#features" className="hover:text-indigo-600">Engineering</a></li>
              <li><a href="#features" className="hover:text-indigo-600">Product & Design</a></li>
              <li><a href="#features" className="hover:text-indigo-600">IT & Operations</a></li>
              <li><a href="#features" className="hover:text-indigo-600">Customer Support</a></li>
            </ul>
          </div>
          <div>
            <h4 className="font-bold text-xs uppercase tracking-wider text-slate-900 mb-3">Security</h4>
            <ul className="space-y-2 text-xs text-slate-600">
              <li><a href="#security" className="hover:text-indigo-600">Tenant Isolation</a></li>
              <li><a href="#security" className="hover:text-indigo-600">Rotating Tokens</a></li>
              <li><a href="#security" className="hover:text-indigo-600">Audit Logs</a></li>
              <li><a href="#security" className="hover:text-indigo-600">DPDP Compliance</a></li>
            </ul>
          </div>
          <div>
            <h4 className="font-bold text-xs uppercase tracking-wider text-slate-900 mb-3">Company</h4>
            <ul className="space-y-2 text-xs text-slate-600">
              <li><span className="text-slate-500">FlutterFlirt Private Limited</span></li>
              <li><span className="text-slate-500">Bengaluru 560045, India</span></li>
              <li><span className="text-slate-500">info@flutterflirt.com</span></li>
            </ul>
          </div>
        </div>
        <div className="max-w-7xl mx-auto pt-6 flex flex-col sm:flex-row items-center justify-between text-xs text-slate-500 gap-2">
          <span>© {new Date().getFullYear()} FlutterFlirt Private Limited. All rights reserved.</span>
          <span>FlutterFlirt Connect v1.0</span>
        </div>
      </footer>
    </div>
  );
};
