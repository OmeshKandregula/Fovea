import { useUser, useClerk } from "@clerk/react";

export type AuthUser = { id: string; email: string | undefined };

export function useAuth() {
  const { user, isLoaded } = useUser();
  const authUser: AuthUser | null = user
    ? { id: user.id, email: user.primaryEmailAddress?.emailAddress }
    : null;
  return { user: authUser, loading: !isLoaded };
}

export function useSignOut() {
  const { signOut } = useClerk();
  return { signOut: () => signOut() };
}
