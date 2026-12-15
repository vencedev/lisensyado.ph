"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { api } from "@/lib/api";
import type { components } from "@/lib/api.types";

type StaffRoleUser = components["schemas"]["StaffRoleUserDto"];
type Capability = components["schemas"]["CapabilityDto"];
type UpdateStaffRole = components["schemas"]["UpdateStaffRoleDto"];
type CapabilityKey = NonNullable<UpdateStaffRole["capabilities"]>[number];

export default function AdminRolesClient() {
  const queryClient = useQueryClient();
  const [selectedRoleId, setSelectedRoleId] = useState("");
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [programScope, setProgramScope] = useState<"all" | "selected">("all");
  const [programIds, setProgramIds] = useState<string[]>([]);
  const [createProgramScope, setCreateProgramScope] = useState<
    "all" | "selected"
  >("selected");
  const [createProgramIds, setCreateProgramIds] = useState<string[]>([]);
  const [selectedCapabilities, setSelectedCapabilities] = useState<
    CapabilityKey[]
  >([]);
  const [layoutOrder, setLayoutOrder] = useState<string[]>([]);
  const [userSearch, setUserSearch] = useState("");
  const [error, setError] = useState<string | null>(null);

  const meQuery = useQuery({
    queryKey: ["auth", "me"],
    queryFn: async () => {
      const res = await api.GET("/auth/me");
      if (res.error) throw new Error("Unable to load your account");
      return res.data;
    },
  });
  const portalAccessQuery = useQuery({
    queryKey: ["auth", "portal-access"],
    queryFn: async () => {
      const res = await api.GET("/auth/portal-access");
      if (res.error) throw new Error("Unable to load your portal access");
      return res.data;
    },
  });
  const rolesQuery = useQuery({
    queryKey: ["admin", "staff-roles"],
    queryFn: async () => {
      const res = await api.GET("/admin/staff-roles");
      if (res.error) throw new Error("Unable to load Staff Roles");
      return res.data ?? [];
    },
  });
  const capabilitiesQuery = useQuery({
    queryKey: ["admin", "staff-role-capabilities"],
    queryFn: async () => {
      const res = await api.GET("/admin/staff-roles/capabilities");
      if (res.error) throw new Error("Unable to load available capabilities");
      return res.data ?? [];
    },
  });
  const usersQuery = useQuery({
    queryKey: ["admin", "staff-role-users"],
    queryFn: async () => {
      const res = await api.GET("/admin/staff-roles/users");
      if (res.error) throw new Error("Unable to load Users");
      return res.data ?? [];
    },
  });
  const programsQuery = useQuery({
    queryKey: ["programs"],
    queryFn: async () => {
      const res = await api.GET("/programs");
      if (res.error) throw new Error("Unable to load Programs");
      return res.data ?? [];
    },
  });

  const isAdmin = meQuery.data?.role === "admin";
  const selectedRole = rolesQuery.data?.find(
    (role) => role.id === selectedRoleId,
  );
  const currentCapabilities = portalAccessQuery.data?.capabilities ?? [];

  const invalidateManagementData = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin", "staff-roles"] });
    void queryClient.invalidateQueries({
      queryKey: ["admin", "staff-role-users"],
    });
    void queryClient.invalidateQueries({
      queryKey: ["auth", "portal-access"],
    });
  };

  const createRole = useMutation({
    mutationFn: async () => {
      const res = await api.POST("/admin/staff-roles", {
        body: {
          name: name.trim(),
          description: description.trim() || undefined,
          programScope: createProgramScope,
          programIds: createProgramIds,
        },
      });
      if (res.error) throw new Error("Failed to create Staff Role");
      return res.data;
    },
    onSuccess: (role) => {
      setError(null);
      setIsCreateDialogOpen(false);
      setSelectedRoleId(role.id);
      setProgramScope(role.programScope);
      setProgramIds(role.programIds);
      setSelectedCapabilities([]);
      setLayoutOrder(role.navigationOrder);
      invalidateManagementData();
    },
    onError: (cause) =>
      setError(
        cause instanceof Error ? cause.message : "Failed to create role",
      ),
  });

  const updateRole = useMutation({
    mutationFn: async () => {
      if (!selectedRole) throw new Error("Select a Staff Role first");
      const body: UpdateStaffRole = {
        name: name.trim(),
        description,
        capabilities: selectedCapabilities,
        programScope,
        programIds,
      };
      const res = await api.PATCH("/admin/staff-roles/{roleId}", {
        params: { path: { roleId: selectedRole.id } },
        body,
      });
      if (res.error) throw new Error("Failed to save Staff Role");
      return res.data;
    },
    onSuccess: () => {
      setError(null);
      invalidateManagementData();
    },
    onError: (cause) =>
      setError(cause instanceof Error ? cause.message : "Failed to save role"),
  });

  const activateRole = useMutation({
    mutationFn: async () => {
      if (!selectedRole) throw new Error("Select a Staff Role first");
      const res = await api.POST("/admin/staff-roles/{roleId}/activate", {
        params: { path: { roleId: selectedRole.id } },
      });
      if (res.error) throw new Error("Failed to activate Staff Role");
      return res.data;
    },
    onSuccess: invalidateManagementData,
    onError: (cause) =>
      setError(
        cause instanceof Error ? cause.message : "Failed to activate role",
      ),
  });

  const retireRole = useMutation({
    mutationFn: async () => {
      if (!selectedRole) throw new Error("Select a Staff Role first");
      const res = await api.POST("/admin/staff-roles/{roleId}/retire", {
        params: { path: { roleId: selectedRole.id } },
      });
      if (res.error) throw new Error("Failed to retire Staff Role");
      return res.data;
    },
    onSuccess: invalidateManagementData,
    onError: (cause) =>
      setError(
        cause instanceof Error ? cause.message : "Failed to retire role",
      ),
  });

  const updateLayout = useMutation({
    mutationFn: async () => {
      if (!selectedRole) throw new Error("Select a Staff Role first");
      const res = await api.PUT("/admin/staff-roles/{roleId}/layout", {
        params: { path: { roleId: selectedRole.id } },
        body: { navigationOrder: layoutOrder },
      });
      if (res.error) throw new Error("Failed to save portal navigation");
      return res.data;
    },
    onSuccess: invalidateManagementData,
    onError: (cause) =>
      setError(
        cause instanceof Error ? cause.message : "Failed to save layout",
      ),
  });

  const updateUserRoles = useMutation({
    mutationFn: async ({
      userId,
      staffRoleIds,
    }: {
      userId: string;
      staffRoleIds: string[];
    }) => {
      const res = await api.PUT("/admin/staff-roles/users/{userId}", {
        params: { path: { userId } },
        body: { staffRoleIds },
      });
      if (res.error) throw new Error("Failed to update Staff Role assignment");
      return res.data;
    },
    onSuccess: () => {
      setError(null);
      invalidateManagementData();
    },
    onError: (cause) =>
      setError(
        cause instanceof Error
          ? cause.message
          : "Failed to update Staff Role assignment",
      ),
  });

  const auditQuery = useQuery({
    queryKey: ["admin", "staff-role-audit"],
    enabled: Boolean(isAdmin),
    queryFn: async () => {
      const res = await api.GET("/admin/staff-roles/audit");
      if (res.error)
        throw new Error("Unable to load the Staff Role audit trail");
      return res.data ?? [];
    },
  });

  const groupedCapabilities = useMemo(() => {
    const groups = new Map<string, Capability[]>();
    for (const capability of capabilitiesQuery.data ?? []) {
      const current = groups.get(capability.group) ?? [];
      current.push(capability);
      groups.set(capability.group, current);
    }
    return [...groups.entries()];
  }, [capabilitiesQuery.data]);

  const filteredUsers = (usersQuery.data ?? []).filter((user) => {
    const query = userSearch.trim().toLowerCase();
    return (
      !query ||
      user.email.toLowerCase().includes(query) ||
      user.fullName.toLowerCase().includes(query)
    );
  });

  function toggleCapability(capability: Capability, checked: boolean) {
    if (!checked) {
      setSelectedCapabilities((current) =>
        current.filter((key) => key !== capability.key),
      );
      return;
    }
    setSelectedCapabilities((current) => [
      ...current,
      capability.key as CapabilityKey,
    ]);
  }

  function selectRole(role: components["schemas"]["StaffRoleDto"]) {
    setSelectedRoleId(role.id);
    setIsCreateDialogOpen(false);
    setName(role.name);
    setDescription(role.description ?? "");
    setProgramScope(role.programScope);
    setProgramIds(role.programIds);
    setSelectedCapabilities(role.capabilities as CapabilityKey[]);
    setLayoutOrder(role.navigationOrder);
    setError(null);
  }

  function toggleUserRole(user: StaffRoleUser, checked: boolean) {
    if (!selectedRole) return;
    const staffRoleIds = checked
      ? [...user.staffRoleIds, selectedRole.id]
      : user.staffRoleIds.filter((id) => id !== selectedRole.id);
    updateUserRoles.mutate({ userId: user.id, staffRoleIds });
  }

  function moveNavigation(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= layoutOrder.length) return;
    setLayoutOrder((current) => {
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  if (
    meQuery.isLoading ||
    portalAccessQuery.isLoading ||
    rolesQuery.isLoading ||
    capabilitiesQuery.isLoading ||
    usersQuery.isLoading ||
    programsQuery.isLoading
  ) {
    return (
      <p className="p-6 text-sm text-ink-secondary">Loading Staff Roles...</p>
    );
  }

  if (
    meQuery.isError ||
    portalAccessQuery.isError ||
    rolesQuery.isError ||
    capabilitiesQuery.isError ||
    usersQuery.isError ||
    programsQuery.isError
  ) {
    return (
      <p
        role="alert"
        className="rounded-2xl bg-surface p-6 text-sm text-danger"
      >
        Unable to load Staff Role management. Refresh the page and try again.
      </p>
    );
  }

  return (
    <div className="space-y-5">
      <section className="rounded-3xl border border-[var(--border-subtle)] bg-surface p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="font-display text-lg font-bold text-ink">
              Staff Roles &amp; Access
            </h1>
            <p className="mt-1 max-w-3xl text-xs text-ink-secondary">
              Define role-specific portals by assigning capabilities to existing
              Users. Capabilities are enforced by the API, not by navigation.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setSelectedRoleId("");
              setName("");
              setDescription("");
              setSelectedCapabilities([]);
              setCreateProgramScope("selected");
              setCreateProgramIds([]);
              setError(null);
              setIsCreateDialogOpen(true);
            }}
            className="rounded-xl bg-accent px-4 py-2 text-xs font-bold text-white"
          >
            Create Staff Role
          </button>
        </div>
      </section>

      {error && !isCreateDialogOpen && (
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700"
        >
          {error}
        </p>
      )}

      <div className="grid gap-5 xl:grid-cols-[280px_minmax(0,1fr)]">
        <aside className="rounded-3xl border border-[var(--border-subtle)] bg-surface p-4 shadow-sm">
          <h2 className="px-2 text-sm font-bold text-ink">Role definitions</h2>
          <div className="mt-3 space-y-2">
            {(rolesQuery.data ?? []).map((role) => (
              <button
                key={role.id}
                type="button"
                onClick={() => selectRole(role)}
                aria-pressed={selectedRoleId === role.id}
                className={`w-full rounded-xl border p-3 text-left ${
                  selectedRoleId === role.id
                    ? "border-accent bg-surface-soft"
                    : "border-[var(--border-subtle)] bg-canvas"
                }`}
              >
                <span className="block text-xs font-bold text-ink">
                  {role.name}
                </span>
                <span className="mt-1 block text-[11px] text-ink-secondary">
                  {role.status} ·{" "}
                  {role.programScope === "all"
                    ? "All Programs"
                    : `${role.programIds.length} Programs`}{" "}
                  · {role.assignedUserCount} assigned
                </span>
              </button>
            ))}
            {rolesQuery.data?.length === 0 && (
              <p className="px-2 py-4 text-xs text-ink-muted">
                No Staff Roles yet.
              </p>
            )}
          </div>
          {isAdmin && (
            <a
              href="#staff-role-audit"
              className="mt-4 inline-block px-2 text-xs font-semibold text-accent underline"
            >
              View audit trail
            </a>
          )}
        </aside>

        {selectedRole && (
          <section className="space-y-5 rounded-3xl border border-[var(--border-subtle)] bg-surface p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold text-ink">
                  {selectedRole.name}
                </h2>
                <p className="mt-1 text-xs text-ink-secondary">
                  {selectedRole.status === "draft"
                    ? "Draft roles grant no access and cannot be assigned."
                    : `${selectedRole.status} · ${selectedRole.assignedUserCount} assigned Users`}
                </p>
              </div>
              <span className="rounded-full bg-canvas px-3 py-1 text-[11px] font-bold uppercase text-ink-secondary">
                {selectedRole.status}
              </span>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-xs font-semibold text-ink-secondary">
                <span>Role name</span>
                <input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  disabled={!isAdmin || selectedRole.status === "retired"}
                  maxLength={50}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-sm text-ink disabled:opacity-60"
                />
              </label>
              <label className="space-y-1 text-xs font-semibold text-ink-secondary">
                <span>Description</span>
                <input
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  disabled={!isAdmin || selectedRole.status === "retired"}
                  maxLength={250}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-sm text-ink disabled:opacity-60"
                />
              </label>
            </div>

            <section className="space-y-3 rounded-2xl border border-[var(--border-subtle)] p-4">
              <div>
                <h3 className="text-sm font-bold text-ink">Program access</h3>
                <p className="mt-1 text-[11px] text-ink-secondary">
                  Choose which Program workspaces this portal shows. Capabilities
                  still determine what its members can do.
                </p>
              </div>
              <div className="flex flex-wrap gap-4 text-xs text-ink">
                <label className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="staff-role-program-scope"
                    checked={programScope === "all"}
                    disabled={!isAdmin || selectedRole.status === "retired"}
                    onChange={() => {
                      setProgramScope("all");
                      setProgramIds([]);
                    }}
                  />
                  All Programs
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="staff-role-program-scope"
                    checked={programScope === "selected"}
                    disabled={!isAdmin || selectedRole.status === "retired"}
                    onChange={() => setProgramScope("selected")}
                  />
                  Selected Programs
                </label>
              </div>
              {programScope === "selected" && (
                <fieldset
                  disabled={!isAdmin || selectedRole.status === "retired"}
                  className="max-h-44 space-y-2 overflow-y-auto rounded-xl border border-[var(--border-subtle)] bg-canvas p-3"
                >
                  <legend className="sr-only">Select Programs for this role</legend>
                  {programsQuery.data?.map((program) => (
                    <label
                      key={program.id}
                      className="flex items-center gap-2 text-xs text-ink"
                    >
                      <input
                        type="checkbox"
                        checked={programIds.includes(program.id)}
                        onChange={(event) =>
                          setProgramIds((current) =>
                            event.target.checked
                              ? [...current, program.id]
                              : current.filter((id) => id !== program.id),
                          )
                        }
                      />
                      <span>
                        {program.name} <span className="text-ink-muted">({program.code})</span>
                      </span>
                    </label>
                  ))}
                  {programsQuery.data?.length === 0 && (
                    <p className="text-xs text-ink-muted">
                      No Programs are available yet.
                    </p>
                  )}
                </fieldset>
              )}
              {programScope === "selected" && programIds.length === 0 && (
                <p role="status" className="text-xs text-danger">
                  Select at least one Program before saving.
                </p>
              )}
            </section>

            <div className="space-y-4">
              <div>
                <h3 className="text-sm font-bold text-ink">Capabilities</h3>
                <p className="mt-1 text-[11px] text-ink-secondary">
                  Each capability authorizes a specific platform action and adds
                  its page to the portal navigation.
                </p>
              </div>
              {groupedCapabilities.map(([group, groupCapabilities]) => (
                <fieldset
                  key={group}
                  className="rounded-2xl border border-[var(--border-subtle)] p-4"
                >
                  <legend className="px-2 text-xs font-bold text-ink">
                    {group}
                  </legend>
                  <div className="grid gap-3 md:grid-cols-2">
                    {groupCapabilities.map((capability) => {
                      const allowed =
                        isAdmin || currentCapabilities.includes(capability.key);
                      const checked = selectedCapabilities.includes(
                        capability.key as CapabilityKey,
                      );
                      return (
                        <label
                          key={capability.key}
                          className={`flex gap-3 rounded-xl border border-[var(--border-subtle)] p-3 ${
                            allowed
                              ? "cursor-pointer bg-canvas"
                              : "bg-surface-soft opacity-60"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={
                              (!allowed && !checked) ||
                              (!isAdmin || selectedRole.status === "retired")
                            }
                            onChange={(event) =>
                              toggleCapability(capability, event.target.checked)
                            }
                            className="mt-0.5 accent-[var(--accent)]"
                          />
                          <span>
                            <span className="block text-xs font-semibold text-ink">
                              {capability.name}
                            </span>
                            <span className="mt-1 block text-[11px] leading-4 text-ink-secondary">
                              {capability.description}
                            </span>
                            {!allowed && (
                              <span className="mt-1 block text-[10px] font-semibold text-ink-muted">
                                You do not hold this capability.
                              </span>
                            )}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
              ))}
            </div>

            <div className="flex flex-wrap gap-2 border-t border-[var(--border-subtle)] pt-4">
              <button
                type="button"
                disabled={
                  updateRole.isPending ||
                  !isAdmin ||
                  selectedRole.status === "retired" ||
                  (programScope === "selected" && programIds.length === 0)
                }
                onClick={() => updateRole.mutate()}
                className="rounded-xl bg-accent px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
              >
                {updateRole.isPending ? "Saving..." : "Save changes"}
              </button>
              {selectedRole.status === "draft" && (
                    <button
                      type="button"
                      disabled={activateRole.isPending || !isAdmin}
                      onClick={() => activateRole.mutate()}
                      className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-xs font-bold text-ink disabled:opacity-50"
                    >
                      Activate
                    </button>
              )}
              {selectedRole.status === "active" && (
                    <button
                      type="button"
                      disabled={retireRole.isPending || !isAdmin}
                      onClick={() => {
                        if (
                          window.confirm(
                            "Retire this role? Its assignments will be removed immediately.",
                          )
                        ) {
                          retireRole.mutate();
                        }
                      }}
                      className="rounded-xl border border-red-200 px-4 py-2 text-xs font-bold text-red-700 disabled:opacity-50"
                    >
                      Retire role
                    </button>
              )}
            </div>

            {selectedRole.status === "active" && (
              <section className="space-y-3 border-t border-[var(--border-subtle)] pt-4">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-ink">
                      Assign existing Users
                    </h3>
                    <p className="mt-1 text-[11px] text-ink-secondary">
                      Assignments apply immediately. Users may hold multiple
                      Staff Roles.
                    </p>
                  </div>
                  <input
                    type="search"
                    value={userSearch}
                    onChange={(event) => setUserSearch(event.target.value)}
                    placeholder="Search name or email"
                    aria-label="Search Users"
                    className="rounded-lg border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-xs text-ink"
                  />
                </div>
                <div className="max-h-80 space-y-1 overflow-y-auto rounded-xl border border-[var(--border-subtle)] bg-canvas p-2">
                  {filteredUsers.map((user) => {
                    const assigned = user.staffRoleIds.includes(
                      selectedRole.id,
                    );
                    const roleWithinCeiling =
                      isAdmin ||
                      selectedRole.capabilities.every((capability) =>
                        currentCapabilities.includes(capability),
                      );
                    const disabled =
                      updateUserRoles.isPending ||
                      (!assigned && !roleWithinCeiling);
                    return (
                      <label
                        key={user.id}
                        className="flex items-center justify-between gap-3 rounded-lg px-3 py-2 hover:bg-surface"
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-xs font-semibold text-ink">
                            {user.fullName}
                          </span>
                          <span className="block truncate text-[11px] text-ink-secondary">
                            {user.email} · {user.role}
                          </span>
                        </span>
                        <input
                          type="checkbox"
                          checked={assigned}
                          disabled={disabled}
                          onChange={(event) =>
                            toggleUserRole(user, event.target.checked)
                          }
                          aria-label={`${assigned ? "Remove" : "Assign"} ${selectedRole.name} for ${user.fullName}`}
                          className="accent-[var(--accent)]"
                        />
                      </label>
                    );
                  })}
                  {filteredUsers.length === 0 && (
                    <p className="p-3 text-xs text-ink-muted">
                      No Users match this search.
                    </p>
                  )}
                </div>
              </section>
            )}

            {isAdmin &&
              selectedRole &&
              selectedRole.status !== "retired" && (
                <section className="space-y-3 border-t border-[var(--border-subtle)] pt-4">
                  <div>
                    <h3 className="text-sm font-bold text-ink">
                      Portal navigation order
                    </h3>
                    <p className="mt-1 text-[11px] text-ink-secondary">
                      Every granted capability stays visible; this order changes
                      presentation only.
                    </p>
                  </div>
                  <ol className="space-y-2">
                    {layoutOrder.map((href, index) => {
                      const capability = (capabilitiesQuery.data ?? []).find(
                        (item) => item.href === href,
                      );
                      return (
                        <li
                          key={`${href}-${index}`}
                          className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2"
                        >
                          <span className="text-xs font-semibold text-ink">
                            {capability?.navigationLabel ?? href}
                          </span>
                          <span className="flex gap-1">
                            <button
                              type="button"
                              aria-label={`Move ${href} up`}
                              disabled={index === 0}
                              onClick={() => moveNavigation(index, -1)}
                              className="rounded-md border border-[var(--border-subtle)] px-2 py-1 text-xs disabled:opacity-40"
                            >
                              ↑
                            </button>
                            <button
                              type="button"
                              aria-label={`Move ${href} down`}
                              disabled={index === layoutOrder.length - 1}
                              onClick={() => moveNavigation(index, 1)}
                              className="rounded-md border border-[var(--border-subtle)] px-2 py-1 text-xs disabled:opacity-40"
                            >
                              ↓
                            </button>
                          </span>
                        </li>
                      );
                    })}
                  </ol>
                  <button
                    type="button"
                    disabled={updateLayout.isPending}
                    onClick={() => updateLayout.mutate()}
                    className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-xs font-bold text-ink disabled:opacity-50"
                  >
                    {updateLayout.isPending ? "Saving..." : "Save navigation"}
                  </button>
                </section>
              )}
          </section>
        )}

        {isCreateDialogOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) {
                setIsCreateDialogOpen(false);
                setError(null);
              }
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape" && !createRole.isPending) {
                setIsCreateDialogOpen(false);
                setError(null);
              }
            }}
          >
            <section
              role="dialog"
              aria-modal="true"
              aria-labelledby="create-staff-role-title"
              aria-describedby="create-staff-role-description"
              className="max-h-[90vh] w-full max-w-xl space-y-5 overflow-y-auto rounded-3xl border border-[var(--border-subtle)] bg-surface p-6 shadow-xl"
            >
              <header className="flex items-start justify-between gap-4">
                <div>
                  <h2
                    id="create-staff-role-title"
                    className="font-display text-lg font-bold text-ink"
                  >
                    Create Staff Role
                  </h2>
                  <p
                    id="create-staff-role-description"
                    className="mt-1 text-xs text-ink-secondary"
                  >
                    Set its name and Program access now. Add Capabilities after
                    creating the draft.
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Close create Staff Role dialog"
                  disabled={createRole.isPending}
                  onClick={() => {
                    setIsCreateDialogOpen(false);
                    setError(null);
                  }}
                  className="rounded-lg border border-[var(--border-subtle)] px-3 py-2 text-xs font-semibold text-ink disabled:opacity-50"
                >
                  Close
                </button>
              </header>

              <form
                className="space-y-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  createRole.mutate();
                }}
              >
                <label className="block space-y-1 text-xs font-semibold text-ink-secondary">
                  <span>Role name</span>
                  <input
                    autoFocus
                    required
                    minLength={2}
                    maxLength={50}
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    placeholder="e.g. Instructor"
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-sm text-ink"
                  />
                </label>

                <label className="block space-y-1 text-xs font-semibold text-ink-secondary">
                  <span>Description <span className="font-normal">(optional)</span></span>
                  <input
                    maxLength={250}
                    value={description}
                    onChange={(event) => setDescription(event.target.value)}
                    placeholder="Briefly describe this role"
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-sm text-ink"
                  />
                </label>

                <fieldset className="space-y-3 rounded-2xl border border-[var(--border-subtle)] p-4">
                  <legend className="px-2 text-xs font-bold text-ink">
                    Program access
                  </legend>
                  <p className="text-[11px] text-ink-secondary">
                    This controls which Program workspaces appear in the portal.
                  </p>
                  <div className="flex flex-wrap gap-4 text-xs text-ink">
                    <label className="flex items-center gap-2">
                      <input
                        type="radio"
                        name="create-staff-role-program-scope"
                        checked={createProgramScope === "all"}
                        onChange={() => {
                          setCreateProgramScope("all");
                          setCreateProgramIds([]);
                        }}
                      />
                      All Programs
                    </label>
                    <label className="flex items-center gap-2">
                      <input
                        type="radio"
                        name="create-staff-role-program-scope"
                        checked={createProgramScope === "selected"}
                        onChange={() => setCreateProgramScope("selected")}
                      />
                      Choose Programs
                    </label>
                  </div>
                  {createProgramScope === "selected" && (
                    <div className="max-h-40 space-y-2 overflow-y-auto rounded-xl border border-[var(--border-subtle)] bg-canvas p-3">
                      {programsQuery.data?.map((program) => (
                        <label
                          key={program.id}
                          className="flex items-center gap-2 text-xs text-ink"
                        >
                          <input
                            type="checkbox"
                            checked={createProgramIds.includes(program.id)}
                            onChange={(event) =>
                              setCreateProgramIds((current) =>
                                event.target.checked
                                  ? [...current, program.id]
                                  : current.filter((id) => id !== program.id),
                              )
                            }
                          />
                          <span>
                            {program.name}{" "}
                            <span className="text-ink-muted">
                              ({program.code})
                            </span>
                          </span>
                        </label>
                      ))}
                      {programsQuery.data?.length === 0 && (
                        <p className="text-xs text-ink-muted">
                          No Programs are available yet.
                        </p>
                      )}
                    </div>
                  )}
                </fieldset>

                {error && (
                  <p
                    role="alert"
                    className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700"
                  >
                    {error}
                  </p>
                )}

                <footer className="flex justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
                  <button
                    type="button"
                    disabled={createRole.isPending}
                    onClick={() => {
                      setIsCreateDialogOpen(false);
                      setError(null);
                    }}
                    className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-xs font-bold text-ink disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={
                      createRole.isPending ||
                      name.trim().length < 2 ||
                      (createProgramScope === "selected" &&
                        createProgramIds.length === 0)
                    }
                    className="rounded-xl bg-accent px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
                  >
                    {createRole.isPending ? "Creating..." : "Create draft role"}
                  </button>
                </footer>
              </form>
            </section>
          </div>
        )}
      </div>

      {isAdmin && (
        <section
          id="staff-role-audit"
          className="rounded-3xl border border-[var(--border-subtle)] bg-surface p-5 shadow-sm"
        >
          <h2 className="font-display text-base font-bold text-ink">
            Staff Role audit trail
          </h2>
          {auditQuery.isLoading ? (
            <p className="mt-3 text-xs text-ink-secondary">Loading audit...</p>
          ) : auditQuery.isError ? (
            <p role="alert" className="mt-3 text-xs text-red-700">
              Unable to load the audit trail.
            </p>
          ) : (
            <div className="mt-3 space-y-2">
              {(auditQuery.data ?? []).map((event) => (
                <article
                  key={event.id}
                  className="rounded-xl border border-[var(--border-subtle)] bg-canvas p-3"
                >
                  <p className="text-xs font-bold text-ink">{event.action}</p>
                  <p className="mt-1 text-[11px] text-ink-secondary">
                    {new Date(event.createdAt).toLocaleString()} · Actor{" "}
                    {event.actorUserId}
                  </p>
                  <details className="mt-2 text-[11px] text-ink-secondary">
                    <summary className="cursor-pointer">Change details</summary>
                    <pre className="mt-2 overflow-x-auto whitespace-pre-wrap">
                      {JSON.stringify(
                        { before: event.beforeJson, after: event.afterJson },
                        null,
                        2,
                      )}
                    </pre>
                  </details>
                </article>
              ))}
              {auditQuery.data?.length === 0 && (
                <p className="text-xs text-ink-muted">No audit records yet.</p>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
