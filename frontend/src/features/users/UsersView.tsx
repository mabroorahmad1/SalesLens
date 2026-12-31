import { useState, useEffect, useCallback } from "react";
import { UserPlus, Trash2, RefreshCw, Users2 } from "lucide-react";
import { Button } from "@/shared/ui/Button";
import { SearchInput } from "@/shared/ui/SearchInput";
import { TableSkeleton } from "@/shared/ui/TableSkeleton";
import { PageHeader } from "@/shared/ui/PageHeader";
import { EmptyState } from "@/shared/ui/EmptyState";
import { UserFormModal } from "@/features/users/UserFormModal";
import { notify } from "@/shared/lib/notify";
import { api, type UserItem, type UserSummary } from "@/shared/lib/api";
import { formatDate } from "@/shared/lib/format";

export interface UsersViewProps {
  currentUser?: UserSummary | null;
  onNavigate?: (nav: string) => void;
}

export function UsersView({
  currentUser,
  onNavigate: _onNavigate,
}: UsersViewProps) {
  const [users, setUsers] = useState<UserItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);

  const fetchUsers = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await api.users.list();
      setUsers(data || []);
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Failed to load team members.";
      notify.error(msg);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  const filteredUsers = users.filter((u) => {
    const q = searchQuery.toLowerCase();
    return (
      u.email.toLowerCase().includes(q) ||
      u.display_name.toLowerCase().includes(q) ||
      u.role.toLowerCase().includes(q)
    );
  });

  const handleToggleActive = async (user: UserItem) => {
    if (user.is_owner) {
      notify.error("Organization owner cannot be deactivated.");
      return;
    }

    try {
      await api.users.update(user.id, { is_active: !user.is_active });
      notify.success(`User '${user.display_name}' status updated.`);
      await fetchUsers();
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Could not update user status.";
      notify.error(msg);
    }
  };

  const handleDeleteUser = async (user: UserItem) => {
    if (user.is_owner) {
      notify.error("Organization owner account cannot be deleted.");
      return;
    }
    if (currentUser && currentUser.id === user.id) {
      notify.error("You cannot delete your own account.");
      return;
    }

    if (
      !window.confirm(
        `Are you sure you want to remove user '${user.display_name}'?`
      )
    ) {
      return;
    }

    try {
      await api.users.delete(user.id);
      notify.success(`User '${user.display_name}' removed.`);
      await fetchUsers();
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Could not delete user.";
      notify.error(msg);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 bg-[var(--canvas-bg)]">
      <div className="p-4 sm:p-6 space-y-6 w-full">
        <PageHeader
          title="Users & Roles"
          description="Control workspace access, role permissions, and active session privileges."
          actions={
            <>
              <Button
                variant="secondary"
                size="sm"
                onClick={fetchUsers}
                title="Refresh users"
                disabled={isLoading}
                leftIcon={
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`}
                  />
                }
              >
                Refresh
              </Button>

              <Button
                variant="primary"
                size="md"
                leftIcon={<UserPlus className="w-4 h-4" />}
                onClick={() => setIsModalOpen(true)}
              >
                Add User
              </Button>
            </>
          }
        />

        {/* Toolbar */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <span className="text-[11px] text-slate-500 tabular-nums font-medium">
            Showing {filteredUsers.length} workspace members
          </span>
          <div className="w-full sm:w-64">
            <SearchInput
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search user, email or role..."
            />
          </div>
        </div>

        {/* Users Table */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
          <div className="overflow-x-auto">
            {isLoading ? (
              <TableSkeleton rows={5} columns={5} />
            ) : (
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                    <th className="px-4 py-3">User</th>
                    <th className="px-4 py-3">Role</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Joined Date</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredUsers.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4">
                        <EmptyState
                          icon={<Users2 className="w-5 h-5" />}
                          title="No users found"
                          description="No members match your search criteria."
                        />
                      </td>
                    </tr>
                  ) : (
                    filteredUsers.map((u) => (
                      <tr
                        key={u.id}
                        className="hover:bg-slate-50/80 transition-colors"
                      >
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-2.5">
                            <div className="h-7 w-7 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center text-[10px] font-bold text-[var(--primary)] shrink-0 font-heading">
                              {(u.display_name || u.email)
                                .slice(0, 2)
                                .toUpperCase()}
                            </div>
                            <div>
                              <p className="font-semibold text-slate-900">
                                {u.display_name}
                              </p>
                              <p className="text-slate-500 text-[11px]">
                                {u.email}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3.5">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium border ${
                              u.role === "owner" || u.role === "admin"
                                ? "bg-slate-100 text-slate-800 border-slate-200"
                                : "bg-emerald-50 text-[var(--primary)] border-emerald-200"
                            }`}
                          >
                            <span className="capitalize">{u.role}</span>
                          </span>
                        </td>
                        <td className="px-4 py-3.5">
                          <button
                            type="button"
                            onClick={() => handleToggleActive(u)}
                            disabled={u.is_owner}
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold cursor-pointer border transition-colors ${
                              u.is_active
                                ? "bg-emerald-50 text-[var(--primary)] border-emerald-200 hover:bg-emerald-100"
                                : "bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200"
                            } ${
                              u.is_owner ? "cursor-not-allowed opacity-80" : ""
                            }`}
                            title={
                              u.is_owner
                                ? "Owner cannot be deactivated"
                                : "Toggle active status"
                            }
                          >
                            {u.is_active ? "Active" : "Inactive"}
                          </button>
                        </td>
                        <td className="px-4 py-3.5 text-xs text-slate-500 tabular-nums">
                          {formatDate(u.created_at)}
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <div className="flex items-center justify-end gap-1">
                            {!u.is_owner &&
                              (!currentUser || currentUser.id !== u.id) && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteUser(u)}
                                  className="p-1.5 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                                  title="Delete user"
                                  aria-label="Delete user"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>

      <UserFormModal
        isOpen={isModalOpen}
        users={users}
        onClose={() => setIsModalOpen(false)}
        onSuccess={fetchUsers}
      />
    </div>
  );
}
