import { useEffect, useState } from "react";
import { AlertCircle, Check, Lock, X } from "lucide-react";
import { Button } from "@/shared/ui/Button";
import { api, type UserItem } from "@/shared/lib/api";
import { notify } from "@/shared/lib/notify";

export interface UserFormModalProps {
  isOpen: boolean;
  users: UserItem[];
  onClose: () => void;
  onSuccess: () => Promise<void> | void;
}

export function UserFormModal({
  isOpen,
  users,
  onClose,
  onSuccess,
}: UserFormModalProps) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [newEmail, setNewEmail] = useState("");
  const [newName, setNewName] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newConfirmPassword, setNewConfirmPassword] = useState("");
  const [newRole, setNewRole] = useState<"admin" | "analyst">("analyst");
  const [overwriteExisting, setOverwriteExisting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setNewEmail("");
    setNewName("");
    setNewPassword("");
    setNewConfirmPassword("");
    setNewRole("analyst");
    setOverwriteExisting(false);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const existingUserInTeam = users.find(
    (u) => u.email.toLowerCase() === newEmail.trim().toLowerCase()
  );

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !newEmail.trim() ||
      !newName.trim() ||
      !newPassword.trim() ||
      !newConfirmPassword.trim()
    ) {
      notify.error("Please fill in all required fields.");
      return;
    }

    if (newPassword.length < 8) {
      notify.error("Password must be at least 8 characters long.");
      return;
    }

    if (newPassword !== newConfirmPassword) {
      notify.error(
        "Passwords do not match. Please ensure both passwords are identical."
      );
      return;
    }

    if (existingUserInTeam && !overwriteExisting) {
      notify.error(
        "This user is already a member of your team. Check 'Overwrite current password' to update their credentials."
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const created = await api.users.create({
        email: newEmail.trim().toLowerCase(),
        display_name: newName.trim(),
        role: newRole,
        password: newPassword,
        confirm_password: newConfirmPassword,
        overwrite_if_exists: overwriteExisting,
      });

      if (existingUserInTeam) {
        notify.success(
          `Password and profile updated for member '${created.display_name}'.`
        );
      } else {
        notify.success(`Member '${created.display_name}' created successfully.`);
      }

      onClose();
      await onSuccess();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to save user.";
      notify.error(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4 animate-in fade-in duration-150"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-user-modal-title"
    >
      <div
        className="w-full max-w-md bg-white rounded-xl border border-slate-200 shadow-xl p-6 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-3 border-b border-slate-200">
          <div>
            <h2
              id="add-user-modal-title"
              className="text-base font-bold text-slate-900 font-heading"
            >
              Add Workspace Member
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Create credentials for a teammate or update existing member permissions.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 p-1 rounded-md hover:bg-slate-100 cursor-pointer"
            aria-label="Close dialog"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleCreateUser} className="space-y-3.5">
          <div className="space-y-1">
            <label className="block text-sm font-medium text-slate-700">
              Full Name
            </label>
            <input
              type="text"
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g. Jordan Mitchell"
              className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-[var(--primary)] focus:ring-2 focus:ring-[var(--primary)]/15"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-sm font-medium text-slate-700">
              Email Address
            </label>
            <input
              type="email"
              required
              value={newEmail}
              onChange={(e) => {
                const val = e.target.value;
                setNewEmail(val);
                const match = users.find(
                  (u) => u.email.toLowerCase() === val.trim().toLowerCase()
                );
                if (match && !newName) {
                  setNewName(match.display_name);
                  setNewRole(match.role === "admin" ? "admin" : "analyst");
                }
              }}
              placeholder="jordan@company.com"
              className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-[var(--primary)] focus:ring-2 focus:ring-[var(--primary)]/15"
            />
          </div>

          {existingUserInTeam && (
            <div className="p-3 rounded-lg border border-amber-200 bg-amber-50 text-xs text-amber-900 space-y-1.5">
              <div className="flex items-center gap-1.5 font-semibold text-amber-800">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>This user is already a member of your team.</span>
              </div>
              <p className="text-[11px] text-slate-600">
                Account ID{" "}
                <span className="font-calibri text-[11px] text-slate-900">
                  {existingUserInTeam.id}
                </span>{" "}
                will remain unchanged.
              </p>
              <label className="flex items-center gap-2 cursor-pointer pt-1 text-[11px] font-medium text-slate-800">
                <input
                  type="checkbox"
                  checked={overwriteExisting}
                  onChange={(e) => setOverwriteExisting(e.target.checked)}
                  className="rounded border-slate-300 text-[var(--primary)] focus:ring-[var(--primary)] cursor-pointer"
                />
                <span>
                  Overwrite current password and update role for this member
                </span>
              </label>
            </div>
          )}

          <div className="space-y-1">
            <label className="block text-sm font-medium text-slate-700 flex items-center gap-1">
              <Lock className="w-3.5 h-3.5 text-slate-400" /> Initial Password
            </label>
            <input
              type="password"
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Minimum 8 characters"
              className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-[var(--primary)] focus:ring-2 focus:ring-[var(--primary)]/15"
            />
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label className="block text-sm font-medium text-slate-700 flex items-center gap-1">
                <Lock className="w-3.5 h-3.5 text-slate-400" /> Confirm Password
              </label>
              {newConfirmPassword && (
                <span
                  className={`inline-flex items-center gap-1 text-[10px] font-medium ${
                    newPassword === newConfirmPassword
                      ? "text-emerald-700"
                      : "text-rose-600"
                  }`}
                >
                  {newPassword === newConfirmPassword ? (
                    <>
                      <Check className="w-3 h-3" /> Passwords match
                    </>
                  ) : (
                    <>
                      <X className="w-3 h-3" /> Passwords must match
                    </>
                  )}
                </span>
              )}
            </div>
            <input
              type="password"
              required
              value={newConfirmPassword}
              onChange={(e) => setNewConfirmPassword(e.target.value)}
              placeholder="Re-enter password to confirm"
              className={`w-full bg-white border rounded-lg px-3 py-2 text-sm text-slate-900 focus:outline-none ${
                newConfirmPassword && newPassword !== newConfirmPassword
                  ? "border-rose-400 focus:border-rose-500 focus:ring-2 focus:ring-rose-200"
                  : "border-slate-200 focus:border-[var(--primary)] focus:ring-2 focus:ring-[var(--primary)]/15"
              }`}
            />
          </div>

          <div className="space-y-1">
            <label className="block text-sm font-medium text-slate-700">
              Role
            </label>
            <select
              value={newRole}
              onChange={(e) =>
                setNewRole(e.target.value as "admin" | "analyst")
              }
              className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-sm text-slate-800 focus:outline-none focus:border-[var(--primary)] cursor-pointer"
            >
              <option value="analyst">
                Analyst (View Reports & Ingest CSV)
              </option>
              <option value="admin">Admin (Manage Team & Imports)</option>
            </select>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
            <Button
              type="button"
              variant="secondary"
              size="md"
              onClick={onClose}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="md"
              disabled={isSubmitting}
            >
              {isSubmitting
                ? "Saving..."
                : existingUserInTeam && overwriteExisting
                ? "Update Member Password"
                : "Save Member"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

