import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { api } from "./api";

export type Role = "Admin" | "Board" | null;

interface AuthContextValue {
  role: Role;
  loading: boolean;
  login: (password: string) => Promise<Role>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [role, setRole] = useState<Role>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get("/auth/me")
      .then((r) => setRole(r.data.role))
      .catch(() => setRole(null))
      .finally(() => setLoading(false));
  }, []);

  const login = async (password: string): Promise<Role> => {
    const r = await api.post("/auth/login", { password });
    setRole(r.data.role);
    return r.data.role;
  };

  const logout = async () => {
    await api.post("/auth/logout");
    setRole(null);
  };

  return (
    <AuthContext.Provider value={{ role, loading, login, logout }}>{children}</AuthContext.Provider>
  );
}

export function useAuth() {
  const v = useContext(AuthContext);
  if (!v) throw new Error("useAuth must be used inside AuthProvider");
  return v;
}
