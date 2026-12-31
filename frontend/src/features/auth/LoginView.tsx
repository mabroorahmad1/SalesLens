import { useState } from "react";
import { Eye, EyeOff, ArrowRight, Check } from "lucide-react";
import { notify } from "@/shared/lib/notify";
import { api, type UserSummary } from "@/shared/lib/api";
import { AuthDashboardPreview } from "./components/AuthDashboardPreview";

export interface LoginViewProps {
  onLoginSuccess: (user?: UserSummary) => void;
}

export function LoginView({ onLoginSuccess }: LoginViewProps) {
  const [mode, setMode] = useState<"login" | "register_org">("login");
  const [isLoading, setIsLoading] = useState(false);

  // Form Fields
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  // Create Organization Fields
  const [orgName, setOrgName] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const isPasswordConfirmed = confirmPassword.length > 0 && password === confirmPassword;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (password.length < 8) {
      notify.error("Password must be at least 8 characters long.");
      return;
    }

    if (mode === "register_org") {
      if (!orgName.trim()) {
        notify.error("Please enter your organization name.");
        return;
      }
      if (!displayName.trim()) {
        notify.error("Please enter your administrator name.");
        return;
      }
      if (password !== confirmPassword) {
        notify.error("Confirmation password does not match.");
        return;
      }
    }

    setIsLoading(true);

    try {
      const cleanEmail = email.trim().toLowerCase();
      if (mode === "login") {
        const res = await api.auth.login({ email: cleanEmail, password });
        notify.success(`Welcome back, ${res.user?.display_name || "User"}`);
        onLoginSuccess(res.user);
      } else {
        const res = await api.auth.registerOrg({
          org_name: orgName.trim(),
          display_name: displayName.trim(),
          email: cleanEmail,
          password,
          confirm_password: confirmPassword,
        });
        notify.success(`Organization "${orgName.trim()}" created! Welcome, ${res.user?.display_name}`);
        onLoginSuccess(res.user);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Authentication failed.";
      notify.error(msg);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-screen bg-white flex flex-col lg:flex-row antialiased text-slate-900 selection:bg-[var(--primary)] selection:text-white overflow-x-hidden">
      {/* Left Side: Centered Clean White Auth Form */}
      <div className="w-full lg:w-[48%] min-h-screen flex flex-col justify-center items-center px-6 sm:px-12 xl:px-16 py-12 bg-white z-10">
        <div className="w-full max-w-[380px] space-y-6">
          {/* Official Software Logo */}
          <div className="flex flex-col items-center justify-center space-y-1 text-center">
            <img
              src="/logo-transparent.png"
              alt="SalesLens"
              className="h-14 w-auto max-w-[220px] object-contain"
            />
          </div>

          {/* Title */}
          <div className="text-center pt-1">
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight font-heading">
              {mode === "login" ? "Welcome back" : "Create organization"}
            </h1>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Extra fields for Create Organization mode */}
            {mode === "register_org" && (
              <>
                <div className="space-y-1.5">
                  <label className="block text-sm font-medium text-slate-700">
                    Organization name
                  </label>
                  <input
                    type="text"
                    required
                    value={orgName}
                    onChange={(e) => setOrgName(e.target.value)}
                    className="w-full bg-white border border-slate-200 rounded-lg px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[var(--primary)] focus:ring-2 focus:ring-[var(--primary)]/15 transition-all font-sans"
                    placeholder="e.g. Acme Corporation"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-sm font-medium text-slate-700">
                    Your full name
                  </label>
                  <input
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="w-full bg-white border border-slate-200 rounded-lg px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[var(--primary)] focus:ring-2 focus:ring-[var(--primary)]/15 transition-all font-sans"
                    placeholder="e.g. Alex Morgan"
                  />
                </div>
              </>
            )}

            {/* Email Address */}
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">
                Email
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full bg-white border border-slate-200 rounded-lg px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[var(--primary)] focus:ring-2 focus:ring-[var(--primary)]/15 transition-all font-sans"
                placeholder="name@company.com"
              />
            </div>

            {/* Password */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="block text-sm font-medium text-slate-700">
                  Password
                </label>
                {mode === "register_org" && (
                  <span className="text-[11px] text-slate-500">
                    Min 8 characters
                  </span>
                )}
              </div>
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full bg-white border border-slate-200 rounded-lg px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[var(--primary)] focus:ring-2 focus:ring-[var(--primary)]/15 transition-all font-sans pr-10"
                  placeholder="••••••••••••"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1 transition-colors cursor-pointer"
                  tabIndex={-1}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Confirm Password (Required in Create Organization mode) */}
            {mode === "register_org" && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="block text-sm font-medium text-slate-700">
                    Confirm password
                  </label>
                  {confirmPassword.length > 0 && (
                    <span className={`text-[11px] font-medium flex items-center gap-1 ${
                      isPasswordConfirmed ? "text-emerald-700" : "text-amber-700"
                    }`}>
                      {isPasswordConfirmed ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-600" /> Passwords match
                        </>
                      ) : (
                        "Passwords do not match"
                      )}
                    </span>
                  )}
                </div>
                <div className="relative flex items-center">
                  <input
                    type={showConfirmPassword ? "text" : "password"}
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full bg-white border border-slate-200 rounded-lg px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[var(--primary)] focus:ring-2 focus:ring-[var(--primary)]/15 transition-all font-sans pr-10"
                    placeholder="Repeat password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1 transition-colors cursor-pointer"
                    tabIndex={-1}
                    aria-label={showConfirmPassword ? "Hide password" : "Show password"}
                  >
                    {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            {/* Submit Button */}
            <button
              type="submit"
              disabled={isLoading}
              className="w-full mt-2 bg-[var(--primary)] hover:bg-[var(--primary-hover)] active:scale-[0.98] text-white font-semibold py-2.5 px-4 rounded-lg text-sm transition-all duration-150 flex items-center justify-center gap-2 shadow-xs cursor-pointer disabled:opacity-60"
            >
              {isLoading ? (
                <span>Processing...</span>
              ) : (
                <>
                  <span>{mode === "login" ? "Log In" : "Create Organization"}</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          {/* Toggle between Log In and Create Organization */}
          <div className="text-center pt-2">
            {mode === "login" ? (
              <p className="text-xs text-slate-500">
                New to SalesLens?{" "}
                <button
                  type="button"
                  onClick={() => setMode("register_org")}
                  className="font-semibold text-[var(--primary)] hover:underline cursor-pointer"
                >
                  Create organization
                </button>
              </p>
            ) : (
              <p className="text-xs text-slate-500">
                Already have an organization?{" "}
                <button
                  type="button"
                  onClick={() => setMode("login")}
                  className="font-semibold text-[var(--primary)] hover:underline cursor-pointer"
                >
                  Log In
                </button>
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Right Side: High Fidelity Dashboard App Window Preview */}
      <AuthDashboardPreview />
    </div>
  );
}
